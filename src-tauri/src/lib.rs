use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::Manager;

const OLLAMA: &str = "http://127.0.0.1:11434";

fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Pasta de dados indisponível: {error}"))?;
    fs::create_dir_all(&dir).map_err(|error| format!("Não foi possível criar a pasta de dados: {error}"))?;
    Ok(dir)
}

fn workspace_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("workspace.json"))
}

/// Quantos backups do workspace ficam guardados além do atual.
const WORKSPACE_BACKUPS: usize = 5;
/// Intervalo mínimo entre backups: sem isso o debounce de 400 ms encheria
/// as cinco cópias com versões de poucos segundos atrás.
const BACKUP_INTERVAL: Duration = Duration::from_secs(300);

/// `workspace.json.bak` é o mais recente; `.bak.2` até `.bak.5` vêm antes.
fn backup_path(path: &Path, index: usize) -> PathBuf {
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("workspace.json");
    let suffix = if index <= 1 {
        format!("{name}.bak")
    } else {
        format!("{name}.bak.{index}")
    };
    path.with_file_name(suffix)
}

/// Empurra as versões antigas e guarda o estado atual como backup mais novo.
fn rotate_workspace_backup(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    let newest = backup_path(path, 1);
    if let Ok(modified) = fs::metadata(&newest).and_then(|meta| meta.modified()) {
        if modified.elapsed().unwrap_or_default() < BACKUP_INTERVAL {
            return Ok(());
        }
    }

    let oldest = backup_path(path, WORKSPACE_BACKUPS);
    if oldest.exists() {
        fs::remove_file(&oldest).map_err(|error| format!("Backup antigo: {error}"))?;
    }
    for index in (1..WORKSPACE_BACKUPS).rev() {
        let from = backup_path(path, index);
        if from.exists() {
            fs::rename(&from, backup_path(path, index + 1))
                .map_err(|error| format!("Não foi possível rotacionar os backups: {error}"))?;
        }
    }
    fs::copy(path, &newest).map_err(|error| format!("Não foi possível guardar o backup: {error}"))?;
    Ok(())
}

fn read_valid_workspace(path: &Path) -> Option<String> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str::<serde_json::Value>(&raw).ok()?;
    Some(raw)
}

/// Devolve o workspace salvo (ou `null` na primeira execução).
///
/// Se o arquivo principal não for um JSON válido, tenta os backups do mais
/// recente para o mais antigo e restaura o primeiro que abrir.
#[tauri::command]
fn load_workspace(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = workspace_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    if let Some(raw) = read_valid_workspace(&path) {
        return Ok(Some(raw));
    }
    for index in 1..=WORKSPACE_BACKUPS {
        let candidate = backup_path(&path, index);
        if let Some(raw) = read_valid_workspace(&candidate) {
            write_atomic(&path, &raw)?;
            return Ok(Some(raw));
        }
    }
    Err("O workspace salvo está corrompido e não há backup válido.".to_string())
}

/// Grava de forma atômica: escreve no arquivo temporário e renomeia.
fn write_atomic(path: &Path, contents: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Pasta inválida: {error}"))?;
    }
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("tmp");
    let temp = path.with_extension(format!("{extension}.tmp"));
    fs::write(&temp, contents).map_err(|error| format!("Falha ao gravar: {error}"))?;
    fs::rename(&temp, path).map_err(|error| format!("Falha ao confirmar a gravação: {error}"))?;
    Ok(())
}

#[tauri::command]
fn save_workspace(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    let path = workspace_path(&app)?;
    rotate_workspace_backup(&path)?;
    write_atomic(&path, &contents)
}

fn wordbook_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("word-frequency.json"))
}

/// Dicionário pessoal usado nas sugestões de palavras.
#[tauri::command]
fn load_wordbook(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = wordbook_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|error| format!("Não foi possível ler as palavras frequentes: {error}"))
}

#[tauri::command]
fn save_wordbook(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    write_atomic(&wordbook_path(&app)?, &contents)
}

fn secrets_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("secrets.json"))
}

/// Chaves de API ficam fora do workspace, em arquivo próprio.
#[tauri::command]
fn load_secrets(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = secrets_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|error| format!("Não foi possível ler as chaves salvas: {error}"))
}

/// No Unix o arquivo de chaves fica só para o dono; no Windows a pasta de
/// dados já pertence ao usuário.
#[cfg(unix)]
fn restrict_secret_permissions(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o600))
        .map_err(|error| format!("Permissão do arquivo de chaves: {error}"))
}

#[cfg(not(unix))]
fn restrict_secret_permissions(_path: &Path) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn save_secrets(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    let path = secrets_path(&app)?;
    write_atomic(&path, &contents)?;
    restrict_secret_permissions(&path)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncPrompt {
    id: String,
    name: String,
    content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncNote {
    id: String,
    text: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncProject {
    id: String,
    name: String,
    created_at: String,
    #[serde(default)]
    storage_path: String,
    #[serde(default)]
    prompts: Vec<SyncPrompt>,
    #[serde(default)]
    notes: Vec<SyncNote>,
    #[serde(default)]
    meta: serde_json::Value,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncResult {
    id: String,
    path: String,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectManifest {
    #[serde(default)]
    prompts: Vec<String>,
    #[serde(default)]
    notes: Vec<String>,
}

const RESERVED_NAMES: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7",
    "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

fn short_id(id: &str) -> String {
    let short = id
        .rsplit('_')
        .next()
        .unwrap_or(id)
        .chars()
        .filter(|character| character.is_ascii_alphanumeric())
        .take(8)
        .collect::<String>();
    if short.is_empty() {
        "00000000".to_string()
    } else {
        short
    }
}

/// Extensões que o editor entende como arquivos de texto.
const TEXT_EXTENSIONS: [&str; 9] = [
    "md", "markdown", "txt", "csv", "json", "jsonc", "xml", "yaml", "yml",
];

fn extension_of(name: &str) -> Option<&str> {
    Path::new(name).extension().and_then(|value| value.to_str())
}

fn is_text_extension(extension: &str) -> bool {
    TEXT_EXTENSIONS
        .iter()
        .any(|allowed| extension.eq_ignore_ascii_case(allowed))
}

fn strip_text_extension(name: &str) -> &str {
    match extension_of(name) {
        Some(extension) if is_text_extension(extension) => {
            &name[..name.len() - extension.len() - 1]
        }
        _ => name,
    }
}

fn is_reserved(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or(name).to_ascii_uppercase();
    RESERVED_NAMES.contains(&stem.as_str())
}

/// Nome seguro para arquivo/pasta, preservando letras acentuadas.
fn safe_name(value: &str, fallback: &str) -> String {
    let mut out = String::new();
    let mut separator = false;
    for character in value.trim().chars() {
        if character.is_alphanumeric() {
            out.push(character);
            separator = false;
        } else if matches!(character, ' ' | '-' | '_') {
            if !out.is_empty() && !separator {
                out.push('-');
                separator = true;
            }
        }
    }
    let trimmed = out.trim_matches('-').chars().take(80).collect::<String>();
    let mut result = if trimmed.is_empty() { fallback.to_string() } else { trimmed };
    if is_reserved(&result) {
        result = format!("arquivo-{result}");
    }
    result
}

fn unique_file(names: &mut HashSet<String>, name: &str, id: &str) -> String {
    let base = safe_name(strip_text_extension(name), "arquivo");
    let extension = extension_of(name)
        .filter(|value| is_text_extension(value))
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_else(|| "md".to_string());
    let mut candidate = format!("{base}.{extension}");
    let mut suffix = 1;
    while !names.insert(candidate.to_lowercase()) {
        candidate = format!("{base}-{}-{suffix}.{extension}", short_id(id));
        suffix += 1;
    }
    candidate
}

fn project_dir(root: &Path, project: &SyncProject) -> PathBuf {
    let id = short_id(&project.id);
    let saved = PathBuf::from(project.storage_path.trim());
    if !project.storage_path.trim().is_empty()
        && saved.parent() == Some(root)
        && saved
            .file_name()
            .and_then(|name| name.to_str())
            .map(|name| name.contains(&id))
            .unwrap_or(false)
    {
        return saved;
    }
    root.join(format!("{}-{id}", safe_name(&project.name, "projeto")))
}

fn history_files(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file()
                && path
                    .extension()
                    .and_then(|value| value.to_str())
                    .map(is_text_extension)
                    .unwrap_or(false)
        })
        .collect()
}

/// Guarda uma versão anterior antes de sobrescrever o Markdown.
/// A mesma versão não é repetida e o intervalo mínimo evita um arquivo por tecla.
fn snapshot_history(project_dir: &Path, prompt: &SyncPrompt, old: &str) -> Result<(), String> {
    if old.trim().is_empty() || old == prompt.content {
        return Ok(());
    }
    let folder = format!(
        "{}-{}",
        safe_name(strip_text_extension(&prompt.name), "arquivo"),
        short_id(&prompt.id)
    );
    let dir = project_dir.join("historico").join(folder);
    fs::create_dir_all(&dir).map_err(|error| format!("Histórico indisponível: {error}"))?;

    let mut files = history_files(&dir);
    files.sort_by_key(|path| fs::metadata(path).and_then(|meta| meta.modified()).ok());
    if let Some(last) = files.last() {
        if fs::read_to_string(last)
            .map(|contents| contents == old)
            .unwrap_or(false)
        {
            return Ok(());
        }
        if let Ok(modified) = fs::metadata(last).and_then(|meta| meta.modified()) {
            if modified.elapsed().unwrap_or_default() < Duration::from_secs(30) {
                return Ok(());
            }
        }
    }

    let extension = extension_of(&prompt.name)
        .filter(|value| is_text_extension(value))
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_else(|| "md".to_string());
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let mut target = dir.join(format!("{stamp}.{extension}"));
    let mut suffix = 1;
    while target.exists() {
        target = dir.join(format!("{stamp}-{suffix}.{extension}"));
        suffix += 1;
    }
    fs::write(&target, old).map_err(|error| format!("Não foi possível guardar o histórico: {error}"))?;

    let mut all = history_files(&dir);
    all.sort_by_key(|path| fs::metadata(path).and_then(|meta| meta.modified()).ok());
    while all.len() > 30 {
        if let Some(oldest) = all.first() {
            fs::remove_file(oldest).ok();
        }
        all.remove(0);
    }
    Ok(())
}

fn safe_managed_path(subfolder: &str, file: &str) -> Option<PathBuf> {
    let path = Path::new(file);
    if path.components().count() != 1 {
        return None;
    }
    let Component::Normal(_) = path.components().next()? else {
        return None;
    };
    if !path
        .extension()
        .and_then(|value| value.to_str())
        .map(is_text_extension)
        .unwrap_or(false)
    {
        return None;
    }
    Some(Path::new(subfolder).join(path))
}

fn sync_one(root: &Path, project: &SyncProject) -> Result<PathBuf, String> {
    let dir = project_dir(root, project);
    fs::create_dir_all(dir.join("prompts")).map_err(|error| format!("Pasta de prompts: {error}"))?;
    fs::create_dir_all(dir.join("notas")).map_err(|error| format!("Pasta de notas: {error}"))?;
    fs::create_dir_all(dir.join("historico")).map_err(|error| format!("Pasta de histórico: {error}"))?;

    let manifest_path = dir.join("manifest.json");
    let previous = fs::read_to_string(&manifest_path)
        .ok()
        .and_then(|raw| serde_json::from_str::<ProjectManifest>(&raw).ok())
        .unwrap_or_default();
    let mut manifest = ProjectManifest::default();
    let mut prompt_names = HashSet::new();
    let mut prompt_index = Vec::new();

    for prompt in &project.prompts {
        let filename = unique_file(&mut prompt_names, &prompt.name, &prompt.id);
        let target = dir.join("prompts").join(&filename);
        if target.exists() {
            let old = fs::read_to_string(&target).unwrap_or_default();
            if old != prompt.content {
                snapshot_history(&dir, prompt, &old)?;
                write_atomic(&target, &prompt.content)?;
            }
        } else {
            write_atomic(&target, &prompt.content)?;
        }
        manifest.prompts.push(filename.clone());
        prompt_index.push(serde_json::json!({
            "id": prompt.id,
            "name": prompt.name,
            "file": format!("prompts/{filename}")
        }));
    }

    let mut note_names = HashSet::new();
    let mut note_index = Vec::new();
    for note in &project.notes {
        let mut filename = format!("nota-{}.md", short_id(&note.id));
        let mut suffix = 1;
        while !note_names.insert(filename.to_lowercase()) {
            filename = format!("nota-{}-{suffix}.md", short_id(&note.id));
            suffix += 1;
        }
        write_atomic(&dir.join("notas").join(&filename), &note.text)?;
        manifest.notes.push(filename.clone());
        note_index.push(serde_json::json!({
            "id": note.id,
            "file": format!("notas/{filename}")
        }));
    }

    for file in &previous.prompts {
        if !manifest.prompts.contains(file) {
            if let Some(relative) = safe_managed_path("prompts", file) {
                fs::remove_file(dir.join(relative)).ok();
            }
        }
    }
    for file in &previous.notes {
        if !manifest.notes.contains(file) {
            if let Some(relative) = safe_managed_path("notas", file) {
                fs::remove_file(dir.join(relative)).ok();
            }
        }
    }

    let manifest_json = serde_json::to_string_pretty(&manifest)
        .map_err(|error| format!("Manifesto inválido: {error}"))?;
    write_atomic(&manifest_path, &manifest_json)?;

    let mut metadata = if project.meta.is_object() {
        project.meta.clone()
    } else {
        serde_json::json!({})
    };
    if let Some(map) = metadata.as_object_mut() {
        map.insert("id".to_string(), serde_json::json!(project.id));
        map.insert("name".to_string(), serde_json::json!(project.name));
        map.insert("createdAt".to_string(), serde_json::json!(project.created_at));
        map.insert(
            "storagePath".to_string(),
            serde_json::json!(dir.to_string_lossy().to_string()),
        );
        map.insert("prompts".to_string(), serde_json::json!(prompt_index));
        map.insert("notes".to_string(), serde_json::json!(note_index));
    }
    let metadata_json = serde_json::to_string_pretty(&metadata)
        .map_err(|error| format!("Metadados inválidos: {error}"))?;
    write_atomic(&dir.join("projeto.json"), &metadata_json)?;

    let readme = dir.join("LEIA-ME.txt");
    if !readme.exists() {
        let text = format!(
            "Open Winlin Prompt — projeto {}\n\n\
             prompts/    versões atuais dos arquivos de texto\n\
             notas/      notas em Markdown\n\
             historico/  versões anteriores, uma pasta por arquivo\n\
             projeto.json  metadados, quadro, tarefas e biblioteca\n\
             manifest.json controle interno dos arquivos\n",
            project.name
        );
        write_atomic(&readme, &text)?;
    }
    let history_readme = dir.join("historico").join("LEIA-ME.txt");
    if !history_readme.exists() {
        write_atomic(
            &history_readme,
            "Cada arquivo é uma versão anterior de um arquivo de texto.\n\
             Os nomes são carimbos de data e hora em milissegundos.\n",
        )?;
    }

    Ok(dir)
}

#[tauri::command]
fn sync_projects(
    app: tauri::AppHandle,
    projects: Vec<SyncProject>,
) -> Result<Vec<SyncResult>, String> {
    let root = data_dir(&app)?.join("projects");
    fs::create_dir_all(&root).map_err(|error| format!("Pasta de projetos: {error}"))?;
    let mut results = Vec::new();
    for project in &projects {
        let path = sync_one(&root, project)
            .map_err(|error| format!("Projeto \"{}\": {error}", project.name))?;
        results.push(SyncResult {
            id: project.id.clone(),
            path: path.to_string_lossy().to_string(),
        });
    }
    Ok(results)
}

#[tauri::command]
fn delete_project_folder(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let root = data_dir(&app)?.join("projects");
    let target = PathBuf::from(path);
    if target.parent() != Some(root.as_path()) {
        return Err("A pasta não pertence aos projetos do app.".to_string());
    }
    if target.exists() {
        fs::remove_dir_all(&target)
            .map_err(|error| format!("Não foi possível apagar a pasta do projeto: {error}"))?;
    }
    Ok(())
}

#[tauri::command]
fn storage_dir(app: tauri::AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.to_string_lossy().to_string())
}

/* ---------------- skills (.agents) ---------------- */

/// Pasta das skills instaladas: `~/.agents/skills`, a mesma que o
/// `npx skills add -g` usa. O app só lê e escreve ali.
fn skills_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let home = app
        .path()
        .home_dir()
        .map_err(|error| format!("Pasta do usuário indisponível: {error}"))?;
    Ok(home.join(".agents").join("skills"))
}

/// Nome de skill aceito: um só componente de caminho, sem escapar da pasta.
fn safe_skill_name(name: &str) -> Result<String, String> {
    let clean = safe_name(name, "skill");
    if clean != name.trim() || clean.is_empty() {
        return Err(format!("Nome de skill inválido: {name}"));
    }
    Ok(clean)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalSkill {
    name: String,
    title: String,
    description: String,
    files: usize,
    /// Modificação do SKILL.md em milissegundos desde 1970.
    updated_at: u64,
    source: String,
}

/// Lê o frontmatter do SKILL.md: `name`, e `description` (simples ou em bloco).
fn parse_skill_frontmatter(markdown: &str) -> (String, String) {
    let mut title = String::new();
    let mut description = String::new();
    let mut lines = markdown.lines();
    if lines.next().map(str::trim) != Some("---") {
        return (title, description);
    }
    let mut field = "";
    for line in lines {
        let trimmed = line.trim();
        if trimmed == "---" {
            break;
        }
        let indented = line.starts_with(' ') || line.starts_with('\t');
        if indented {
            if field == "description" && !trimmed.is_empty() {
                description.push(' ');
                description.push_str(trimmed);
            }
            continue;
        }
        field = "";
        if let Some(value) = trimmed.strip_prefix("name:") {
            title = value.trim().trim_matches(['"', '\'']).to_string();
            field = "name";
        } else if let Some(value) = trimmed.strip_prefix("description:") {
            let value = value.trim().trim_matches(['"', '\'']);
            if value != ">" && value != "|" {
                description.push_str(value);
            }
            field = "description";
        }
    }
    (title, description.split_whitespace().collect::<Vec<_>>().join(" "))
}

fn count_files(dir: &Path) -> usize {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    entries
        .flatten()
        .map(|entry| {
            let path = entry.path();
            if path.is_dir() {
                count_files(&path)
            } else {
                1
            }
        })
        .sum()
}

fn copy_tree(from: &Path, to: &Path) -> Result<usize, String> {
    fs::create_dir_all(to).map_err(|error| format!("Pasta de destino: {error}"))?;
    let entries = fs::read_dir(from).map_err(|error| format!("Leitura da pasta: {error}"))?;
    let mut copied = 0;
    for entry in entries.flatten() {
        let path = entry.path();
        let target = to.join(entry.file_name());
        if path.is_dir() {
            copied += copy_tree(&path, &target)?;
        } else if fs::copy(&path, &target).is_ok() {
            copied += 1;
        }
    }
    Ok(copied)
}

fn skill_source(lock: &Path, name: &str) -> String {
    let Ok(raw) = fs::read_to_string(lock) else {
        return String::new();
    };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return String::new();
    };
    value
        .get("skills")
        .and_then(|skills| skills.get(name))
        .and_then(|item| item.get("source"))
        .and_then(|source| source.as_str())
        .unwrap_or_default()
        .to_string()
}

#[tauri::command]
fn skills_root(app: tauri::AppHandle) -> Result<String, String> {
    Ok(skills_dir(&app)?.to_string_lossy().to_string())
}

/// Skills instaladas em `~/.agents/skills`, com o título e a origem de cada uma.
#[tauri::command]
fn list_skills(app: tauri::AppHandle) -> Result<Vec<LocalSkill>, String> {
    let dir = skills_dir(&app)?;
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let home = app
        .path()
        .home_dir()
        .map_err(|error| format!("Pasta do usuário indisponível: {error}"))?;
    let lock = home.join(".agents").join(".skill-lock.json");

    let entries = fs::read_dir(&dir).map_err(|error| format!("Leitura das skills: {error}"))?;
    let mut skills = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let manifest = path.join("SKILL.md");
        let markdown = fs::read_to_string(&manifest).unwrap_or_default();
        let (title, description) = parse_skill_frontmatter(&markdown);
        let updated_at = fs::metadata(&manifest)
            .and_then(|meta| meta.modified())
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        skills.push(LocalSkill {
            title: if title.is_empty() { name.clone() } else { title },
            description,
            files: count_files(&path),
            updated_at,
            source: skill_source(&lock, &name),
            name,
        });
    }
    skills.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(skills)
}

/// Conteúdo do SKILL.md de uma skill instalada.
#[tauri::command]
fn read_skill(app: tauri::AppHandle, name: String) -> Result<String, String> {
    let name = safe_skill_name(&name)?;
    let path = skills_dir(&app)?.join(name).join("SKILL.md");
    fs::read_to_string(&path).map_err(|error| format!("Não foi possível ler a skill: {error}"))
}

/// Remove uma skill instalada.
#[tauri::command]
fn delete_skill(app: tauri::AppHandle, name: String) -> Result<(), String> {
    let name = safe_skill_name(&name)?;
    let dir = skills_dir(&app)?.join(name);
    if dir.exists() {
        fs::remove_dir_all(&dir)
            .map_err(|error| format!("Não foi possível remover a skill: {error}"))?;
    }
    Ok(())
}

/// Importa uma SKILL de um arquivo `.md` ou de uma pasta (com SKILL.md).
#[tauri::command]
fn import_skill(app: tauri::AppHandle, path: String) -> Result<Vec<String>, String> {
    let source = PathBuf::from(&path);
    let root = skills_dir(&app)?;
    fs::create_dir_all(&root).map_err(|error| format!("Pasta de skills: {error}"))?;
    let mut imported = Vec::new();

    if source.is_file() {
        let extension = source
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if extension != "md" {
            return Err("Só arquivos .md entram por aqui; pastas e .zip têm o seu caminho.".to_string());
        }
        let stem = source
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("skill");
        let name = safe_name(stem, "skill");
        let target = root.join(&name);
        fs::create_dir_all(&target).map_err(|error| format!("Pasta da skill: {error}"))?;
        fs::copy(&source, target.join("SKILL.md"))
            .map_err(|error| format!("Cópia da skill: {error}"))?;
        imported.push(name);
        return Ok(imported);
    }

    if !source.is_dir() {
        return Err("O caminho escolhido não existe.".to_string());
    }

    /* A pasta escolhida é a skill (tem SKILL.md) ou contém várias skills. */
    let mut candidates = Vec::new();
    if source.join("SKILL.md").is_file() {
        candidates.push(source.clone());
    } else if let Ok(entries) = fs::read_dir(&source) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() && path.join("SKILL.md").is_file() {
                candidates.push(path);
            }
        }
    }
    if candidates.is_empty() {
        return Err("Nenhum SKILL.md encontrado na pasta escolhida.".to_string());
    }

    for candidate in candidates {
        let raw_name = candidate
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("skill");
        let name = safe_name(raw_name, "skill");
        let target = root.join(&name);
        if target.exists() {
            fs::remove_dir_all(&target).map_err(|error| format!("Substituição da skill: {error}"))?;
        }
        copy_tree(&candidate, &target)?;
        imported.push(name);
    }
    Ok(imported)
}

#[derive(Debug, Deserialize)]
struct SkillFileInput {
    path: String,
    /// Conteúdo do arquivo em base64.
    data: String,
}

/// Grava os arquivos de uma skill (usado na importação de `.zip`, que o
/// front-end descompacta): cada caminho é relativo e fica dentro da skill.
#[tauri::command]
fn write_skill_files(
    app: tauri::AppHandle,
    name: String,
    files: Vec<SkillFileInput>,
) -> Result<String, String> {
    use base64::Engine;
    let name = safe_name(&name, "skill");
    let target = skills_dir(&app)?.join(&name);
    if target.exists() {
        fs::remove_dir_all(&target).map_err(|error| format!("Substituição da skill: {error}"))?;
    }
    fs::create_dir_all(&target).map_err(|error| format!("Pasta da skill: {error}"))?;

    let mut written = 0;
    for file in files {
        let relative = Path::new(&file.path);
        if relative.components().next().is_none()
            || relative
                .components()
                .any(|component| !matches!(component, Component::Normal(_)))
        {
            return Err(format!("Caminho inválido dentro do .zip: {}", file.path));
        }
        let destination = target.join(relative);
        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent).map_err(|error| format!("Pasta do arquivo: {error}"))?;
        }
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(file.data.as_bytes())
            .map_err(|error| format!("Arquivo inválido ({}): {error}", file.path))?;
        fs::write(&destination, bytes)
            .map_err(|error| format!("Não foi possível gravar {}: {error}", file.path))?;
        written += 1;
    }
    Ok(format!("{name} ({written} arquivos)"))
}

/* ---------------- skills remotas (skills.sh) e npx ---------------- */

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct RemoteSkill {
    id: String,
    source: String,
    skill_id: String,
    name: String,
    installs: u64,
}

/// Percent-encoding mínimo para a busca (o projeto não tem crate de URL).
fn encode_query(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char)
            }
            b' ' => out.push('+'),
            other => out.push_str(&format!("%{other:02X}")),
        }
    }
    out
}

async fn fetch_skills(query: &str) -> Result<Vec<RemoteSkill>, String> {
    let url = format!("https://skills.sh/api/search?q={}", encode_query(query));
    let response = client()?
        .get(&url)
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .map_err(|error| format!("A busca de skills não respondeu: {error}"))?;
    if !response.status().is_success() {
        return Err(format!("A busca de skills respondeu {}", response.status()));
    }
    let payload: serde_json::Value = response
        .json()
        .await
        .map_err(|error| format!("Resposta inesperada da busca: {error}"))?;
    let items = payload
        .get("skills")
        .and_then(|value| value.as_array())
        .cloned()
        .unwrap_or_default();
    Ok(items
        .iter()
        .map(|item| RemoteSkill {
            id: item.get("id").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
            source: item.get("source").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
            skill_id: item.get("skillId").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
            name: item.get("name").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
            installs: item.get("installs").and_then(|v| v.as_u64()).unwrap_or(0),
        })
        .filter(|skill| !skill.name.is_empty())
        .collect())
}

/// Busca no índice do skills.sh (a mesma fonte do `npx skills find`).
#[tauri::command]
async fn search_remote_skills(query: String) -> Result<Vec<RemoteSkill>, String> {
    fetch_skills(&query).await
}

/// "Mais famosas": junta termos populares, remove repetidas e ordena por instalações.
#[tauri::command]
async fn popular_remote_skills() -> Result<Vec<RemoteSkill>, String> {
    const SEEDS: [&str; 5] = ["react", "design", "review", "agent", "typescript"];
    let mut all: Vec<RemoteSkill> = Vec::new();
    let mut last_error = String::new();
    for seed in SEEDS {
        match fetch_skills(seed).await {
            Ok(mut items) => all.append(&mut items),
            Err(error) => last_error = error,
        }
    }
    if all.is_empty() {
        return Err(if last_error.is_empty() {
            "Nenhuma skill encontrada.".to_string()
        } else {
            last_error
        });
    }
    all.sort_by(|a, b| b.installs.cmp(&a.installs));
    /* A mesma skill aparece em mais de um termo: fica a primeira (mais instalada). */
    let mut seen = HashSet::new();
    all.retain(|skill| seen.insert(skill.id.clone()));
    all.truncate(60);
    Ok(all)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct NodeStatus {
    installed: bool,
    version: String,
}

/// O Node.js (e o npx) é o que roda o CLI `skills`.
#[tauri::command]
async fn node_status() -> Result<NodeStatus, String> {
    let output = tauri::async_runtime::spawn_blocking(|| {
        std::process::Command::new("node").arg("--version").output()
    })
    .await
    .map_err(|error| format!("Não foi possível verificar o Node.js: {error}"))?;

    match output {
        Ok(output) if output.status.success() => Ok(NodeStatus {
            installed: true,
            version: String::from_utf8_lossy(&output.stdout).trim().to_string(),
        }),
        _ => Ok(NodeStatus {
            installed: false,
            version: String::new(),
        }),
    }
}

/// Instala o Node.js LTS pelo winget (no Windows). No Linux, orienta o passo.
#[tauri::command]
async fn install_node() -> Result<String, String> {
    #[cfg(windows)]
    {
        let output = tauri::async_runtime::spawn_blocking(|| {
            std::process::Command::new("winget")
                .args([
                    "install",
                    "--id",
                    "OpenJS.NodeJS.LTS",
                    "-e",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                ])
                .output()
        })
        .await
        .map_err(|error| format!("Não foi possível iniciar o winget: {error}"))?
        .map_err(|error| format!("O winget não está disponível: {error}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        if output.status.success() {
            Ok(stdout)
        } else {
            let stderr = String::from_utf8_lossy(&output.stderr).to_string();
            Err(format!("{}\n{}", stdout.trim(), stderr.trim()).trim().to_string())
        }
    }
    #[cfg(not(windows))]
    {
        Err("Instale o Node.js pelo gerenciador da sua distribuição (ex.: sudo apt install nodejs npm).".to_string())
    }
}

/// Só aceita referências de skill simples: sem espaços nem símbolos de shell.
fn safe_package_ref(reference: &str) -> Result<String, String> {
    let value = reference.trim();
    if value.is_empty() || value.len() > 200 {
        return Err("Referência de skill vazia.".to_string());
    }
    if !value
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || matches!(character, '@' | '/' | '-' | '_' | '.' | ':'))
    {
        return Err(format!("Referência de skill inválida: {reference}"));
    }
    Ok(value.to_string())
}

/// Roda o CLI `skills` pelo npx. No Windows o `npx` é um `.cmd`, então precisa do cmd.
fn run_npx(args: Vec<String>) -> Result<String, String> {
    #[cfg(windows)]
    let mut command = {
        let mut command = std::process::Command::new("cmd");
        command.arg("/C").arg("npx");
        command
    };
    #[cfg(not(windows))]
    let mut command = std::process::Command::new("npx");

    let output = command
        .arg("--yes")
        .args(&args)
        .output()
        .map_err(|error| format!("O npx não está disponível: {error}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    if output.status.success() {
        Ok(stdout)
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();
        let message = format!("{}\n{}", stdout.trim(), stderr.trim());
        Err(message.trim().to_string())
    }
}

/// Instala globalmente: `npx skills add <ref> -g -y`.
#[tauri::command]
async fn install_skill(reference: String) -> Result<String, String> {
    let reference = safe_package_ref(&reference)?;
    tauri::async_runtime::spawn_blocking(move || {
        run_npx(vec![
            "skills".to_string(),
            "add".to_string(),
            reference,
            "-g".to_string(),
            "-y".to_string(),
        ])
    })
    .await
    .map_err(|error| format!("A instalação não terminou: {error}"))?
}

/// Mostra o prompt de uma skill sem instalar: `npx skills use <ref>`.
#[tauri::command]
async fn preview_skill(reference: String) -> Result<String, String> {
    let reference = safe_package_ref(&reference)?;
    tauri::async_runtime::spawn_blocking(move || {
        run_npx(vec!["skills".to_string(), "use".to_string(), reference])
    })
    .await
    .map_err(|error| format!("A leitura da skill não terminou: {error}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project(content: &str) -> SyncProject {
        SyncProject {
            id: "proj_abc12345-0000-0000-0000-000000000000".to_string(),
            name: "Meu projeto".to_string(),
            created_at: "2026-01-01T00:00:00.000Z".to_string(),
            storage_path: String::new(),
            prompts: vec![SyncPrompt {
                id: "prompt_11112222-0000-0000-0000-000000000000".to_string(),
                name: "Guia.md".to_string(),
                content: content.to_string(),
            }],
            notes: vec![SyncNote {
                id: "note_33334444-0000-0000-0000-000000000000".to_string(),
                text: "lembrete".to_string(),
            }],
            meta: serde_json::json!({ "tasks": [] }),
        }
    }

    #[test]
    fn sync_writes_project_files_and_keeps_history() {
        let root = std::env::temp_dir().join(format!(
            "owp-sync-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let first = project("versão um");
        let dir = sync_one(&root, &first).unwrap();
        assert!(dir.join("prompts").join("Guia.md").is_file());
        assert!(dir.join("notas").join("nota-33334444.md").is_file());
        assert!(dir.join("projeto.json").is_file());
        assert!(dir.join("historico").join("LEIA-ME.txt").is_file());

        let target = dir.join("prompts").join("Guia.md");
        let old = fs::read_to_string(&target).unwrap();
        let file = fs::OpenOptions::new().write(true).open(&target).unwrap();
        file.set_times(
            fs::FileTimes::new()
                .set_modified(SystemTime::now() - Duration::from_secs(120)),
        )
        .unwrap();

        let second = project("versão dois");
        sync_one(&root, &second).unwrap();
        let history = dir
            .join("historico")
            .join("Guia-11112222")
            .read_dir()
            .unwrap()
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.extension().and_then(|value| value.to_str()) == Some("md"))
            .collect::<Vec<_>>();
        assert_eq!(history.len(), 1);
        assert_eq!(fs::read_to_string(&history[0]).unwrap(), old);
        assert_eq!(fs::read_to_string(&target).unwrap(), "versão dois");

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn unsafe_traversal_is_reduced_to_a_plain_file_name() {
        assert_eq!(safe_name("../fora", "projeto"), "fora");
        assert_eq!(safe_name("CON", "projeto"), "arquivo-CON");
        assert_eq!(strip_text_extension("😀"), "😀");
        assert_eq!(strip_text_extension("relatorio.final"), "relatorio.final");
        assert_eq!(short_id("proj_..\\..\\evil"), "evil");
        assert_eq!(short_id("proj_é"), "00000000");
        assert_eq!(unique_file(&mut HashSet::new(), "../Guia.md", "prompt_1"), "Guia.md");
        assert_eq!(
            unique_file(&mut HashSet::new(), "dados.JSON", "prompt_1"),
            "dados.json"
        );
        assert_eq!(
            unique_file(&mut HashSet::new(), "planilha.csv", "prompt_1"),
            "planilha.csv"
        );
    }

    #[test]
    fn sync_keeps_the_text_file_extension() {
        let root = std::env::temp_dir().join(format!(
            "owp-ext-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let mut project = project("{\"ok\":true}");
        project.prompts[0].name = "dados.json".to_string();
        project.prompts.push(SyncPrompt {
            id: "prompt_55556666-0000-0000-0000-000000000000".to_string(),
            name: "tabela.csv".to_string(),
            content: "a,b\n1,2\n".to_string(),
        });
        let dir = sync_one(&root, &project).unwrap();
        assert!(dir.join("prompts").join("dados.json").is_file());
        assert!(dir.join("prompts").join("tabela.csv").is_file());

        let target = dir.join("prompts").join("dados.json");
        let old = fs::read_to_string(&target).unwrap();
        let file = fs::OpenOptions::new().write(true).open(&target).unwrap();
        file.set_times(
            fs::FileTimes::new()
                .set_modified(SystemTime::now() - Duration::from_secs(120)),
        )
        .unwrap();
        project.prompts[0].content = "{\"ok\":false}".to_string();
        sync_one(&root, &project).unwrap();

        let history = dir
            .join("historico")
            .join("dados-11112222")
            .read_dir()
            .unwrap()
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.extension().and_then(|value| value.to_str()) == Some("json"))
            .collect::<Vec<_>>();
        assert_eq!(history.len(), 1);
        assert_eq!(fs::read_to_string(&history[0]).unwrap(), old);

        fs::remove_dir_all(&root).unwrap();
    }

    fn temp_root(prefix: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "{prefix}-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ))
    }

    #[test]
    fn workspace_backup_rotates_and_recovers_the_newest_valid_file() {
        let root = temp_root("owp-backup");
        fs::create_dir_all(&root).unwrap();
        let path = root.join("workspace.json");

        /* Primeira gravação: ainda não há o que copiar. */
        rotate_workspace_backup(&path).unwrap();
        assert!(!backup_path(&path, 1).exists());

        fs::write(&path, "{\"versao\":1}").unwrap();
        rotate_workspace_backup(&path).unwrap();
        assert_eq!(
            fs::read_to_string(backup_path(&path, 1)).unwrap(),
            "{\"versao\":1}"
        );

        /* O intervalo mínimo evita backups repetidos em segundos. */
        fs::write(&path, "{\"versao\":2}").unwrap();
        rotate_workspace_backup(&path).unwrap();
        assert_eq!(
            fs::read_to_string(backup_path(&path, 1)).unwrap(),
            "{\"versao\":1}"
        );

        /* Envelhece o backup e roda de novo: a versão antiga desce na fila. */
        let file = fs::OpenOptions::new()
            .write(true)
            .open(backup_path(&path, 1))
            .unwrap();
        file.set_times(
            fs::FileTimes::new()
                .set_modified(SystemTime::now() - BACKUP_INTERVAL - Duration::from_secs(30)),
        )
        .unwrap();
        rotate_workspace_backup(&path).unwrap();
        assert_eq!(
            fs::read_to_string(backup_path(&path, 1)).unwrap(),
            "{\"versao\":2}"
        );
        assert_eq!(
            fs::read_to_string(backup_path(&path, 2)).unwrap(),
            "{\"versao\":1}"
        );

        /* Arquivo principal corrompido: a leitura válida só acha o backup. */
        fs::write(&path, "{ isso não é json").unwrap();
        assert_eq!(read_valid_workspace(&path), None);
        assert_eq!(
            read_valid_workspace(&backup_path(&path, 1)).as_deref(),
            Some("{\"versao\":2}")
        );

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn attachment_names_are_sanitized() {
        assert_eq!(attachment_extension("foto.PNG"), "png");
        assert_eq!(attachment_extension("sem-extensao"), "bin");
        assert_eq!(attachment_extension("../../evil.sh"), "sh");
        assert_eq!(attachment_extension("nome.ta r"), "tar");
        assert_eq!(safe_attachment_id("att_1234-abcd"), "att_1234-abcd");
        assert_eq!(safe_attachment_id("../../fora"), "fora");
        assert_eq!(safe_attachment_id(""), "anexo");
    }

    #[test]
    fn skill_frontmatter_reads_name_and_description() {
        let (name, description) = parse_skill_frontmatter(
            "---\nname: ponytail\ndescription: >\n  Lazy senior dev mode:\n  the smallest change.\n---\n\n# Corpo",
        );
        assert_eq!(name, "ponytail");
        assert_eq!(description, "Lazy senior dev mode: the smallest change.");

        let (name, description) =
            parse_skill_frontmatter("---\nname: \"com aspas\"\ndescription: uma linha\n---\n");
        assert_eq!(name, "com aspas");
        assert_eq!(description, "uma linha");

        let (name, description) = parse_skill_frontmatter("# sem frontmatter");
        assert_eq!(name, "");
        assert_eq!(description, "");
    }

    #[test]
    fn skill_names_and_references_stay_inside_the_folder() {
        assert_eq!(safe_skill_name("ponytail").unwrap(), "ponytail");
        assert!(safe_skill_name("../fora").is_err());
        assert!(safe_skill_name("a/b").is_err());
        assert!(safe_skill_name("").is_err());

        assert!(safe_package_ref("vercel-labs/agent-skills@vercel-react-best-practices").is_ok());
        assert!(safe_package_ref("react").is_ok());
        assert!(safe_package_ref("skill & del").is_err());
        assert!(safe_package_ref("a; b").is_err());
        assert!(safe_package_ref("").is_err());

        assert_eq!(encode_query("react hooks"), "react+hooks");
        assert_eq!(encode_query("ação"), "a%C3%A7%C3%A3o");
    }
}


#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|error| format!("Não foi possível abrir o arquivo: {error}"))
}

#[tauri::command]
fn read_file_base64(path: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = fs::read(&path).map_err(|error| format!("Não foi possível abrir o arquivo: {error}"))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

/// Pasta de anexos de um projeto: sempre dentro de `projects/`, nunca fora.
fn attachment_dir(app: &tauri::AppHandle, project_dir: &str) -> Result<PathBuf, String> {
    let root = data_dir(app)?.join("projects");
    let project = PathBuf::from(project_dir);
    if project == root || !project.starts_with(&root) {
        return Err("A pasta do projeto não pertence ao app.".to_string());
    }
    Ok(project.join("anexos"))
}

fn attachment_extension(name: &str) -> String {
    Path::new(name)
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| {
            value
                .chars()
                .filter(|character| character.is_ascii_alphanumeric())
                .take(12)
                .collect::<String>()
                .to_ascii_lowercase()
        })
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "bin".to_string())
}

fn safe_attachment_id(id: &str) -> String {
    let clean = id
        .chars()
        .filter(|character| character.is_ascii_alphanumeric() || matches!(character, '_' | '-'))
        .take(64)
        .collect::<String>();
    if clean.is_empty() {
        "anexo".to_string()
    } else {
        clean
    }
}

/// Grava os bytes de um anexo em `anexos/` do projeto e devolve o caminho
/// relativo à pasta do projeto, que é o que fica guardado no workspace.
#[tauri::command]
fn write_attachment_file(
    app: tauri::AppHandle,
    project_dir: String,
    id: String,
    name: String,
    data: String,
) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.as_bytes())
        .map_err(|error| format!("Anexo inválido: {error}"))?;
    let dir = attachment_dir(&app, &project_dir)?;
    fs::create_dir_all(&dir).map_err(|error| format!("Pasta de anexos: {error}"))?;
    let filename = format!("{}.{}", safe_attachment_id(&id), attachment_extension(&name));
    fs::write(dir.join(&filename), bytes)
        .map_err(|error| format!("Não foi possível gravar o anexo: {error}"))?;
    Ok(format!("anexos/{filename}"))
}

/// Apaga o arquivo de um anexo removido. Só aceita caminhos em `anexos/`.
#[tauri::command]
fn delete_attachment_file(
    app: tauri::AppHandle,
    project_dir: String,
    relative: String,
) -> Result<(), String> {
    let path = Path::new(&relative);
    let file_name = path
        .file_name()
        .ok_or_else(|| "Caminho de anexo inválido.".to_string())?;
    if path.parent() != Some(Path::new("anexos")) {
        return Err("Caminho de anexo inválido.".to_string());
    }
    let target = attachment_dir(&app, &project_dir)?.join(file_name);
    if target.exists() {
        fs::remove_file(&target)
            .map_err(|error| format!("Não foi possível apagar o anexo: {error}"))?;
    }
    Ok(())
}

/// Abre um arquivo (ou pasta) no aplicativo padrão do sistema.
///
/// Passa pelo Rust de propósito: a API `Opener` do plugin não aplica o escopo
/// do ACL, então o caminho escolhido pelo usuário sempre abre — no front-end o
/// `open_path` era barrado pelo escopo e o botão "Abrir no sistema" não fazia
/// nada. O caminho vem do diálogo do sistema ou do próprio projeto.
#[tauri::command]
fn open_with_system(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if !Path::new(&path).exists() {
        return Err("O arquivo não está mais no caminho original.".to_string());
    }
    app.opener()
        .open_path(&path, None::<&str>)
        .map_err(|error| format!("Não foi possível abrir no sistema: {error}"))
}

/// Mostra um arquivo ou pasta no explorador de arquivos.
#[tauri::command]
fn reveal_in_explorer(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let target = PathBuf::from(&path);
    /* Arquivo apagado: revela a pasta mais próxima que ainda existe. */
    let target = if target.exists() {
        target
    } else {
        target
            .parent()
            .filter(|parent| parent.exists())
            .map(Path::to_path_buf)
            .ok_or_else(|| "O caminho não existe mais.".to_string())?
    };
    app.opener()
        .reveal_item_in_dir(&target)
        .map_err(|error| format!("Não foi possível mostrar no explorador: {error}"))
}

const IGNORED_DIRS: [&str; 7] = [".git", "node_modules", "dist", "target", ".svelte-kit", "__pycache__", ".next"];

/// Arquivos da pasta do projeto, em caminhos relativos e com barras normais.
#[tauri::command]
fn list_folder_files(dir: String) -> Result<Vec<String>, String> {
    let root = PathBuf::from(&dir);
    if !root.is_dir() {
        return Err("A pasta apontada não existe ou não é uma pasta.".to_string());
    }
    let mut out = Vec::new();
    collect_files(&root, &root, &mut out, 0);
    out.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
    out.truncate(300);
    Ok(out)
}

fn collect_files(root: &Path, dir: &Path, out: &mut Vec<String>, depth: usize) {
    if depth > 8 || out.len() >= 300 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || IGNORED_DIRS.contains(&name.as_str()) {
            continue;
        }
        let path = entry.path();
        if path.is_dir() {
            collect_files(root, &path, out, depth + 1);
        } else if path.is_file() {
            if let Ok(rel) = path.strip_prefix(root) {
                out.push(rel.to_string_lossy().replace('\\', "/"));
            }
        }
    }
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Pasta inválida: {error}"))?;
    }
    fs::write(&path, contents).map_err(|error| format!("Falha ao salvar o arquivo: {error}"))
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|error| format!("Cliente HTTP indisponível: {error}"))
}

/// Lista os modelos instalados no Ollama (usa a rede local direto do Rust,
/// sem depender de CORS na WebView).
#[tauri::command]
async fn ai_status() -> Result<Vec<String>, String> {
    let response = client()?
        .get(format!("{OLLAMA}/api/tags"))
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .map_err(|error| format!("O Ollama não respondeu: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("O Ollama respondeu {}", response.status()));
    }

    let payload: serde_json::Value = response
        .json()
        .await
        .map_err(|error| format!("Resposta inesperada do Ollama: {error}"))?;

    let models = payload
        .get("models")
        .and_then(|value| value.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|model| model.get("name").and_then(|name| name.as_str()))
                .map(str::to_string)
                .collect::<Vec<String>>()
        })
        .unwrap_or_default();

    Ok(models)
}

#[tauri::command]
async fn ai_generate(
    model: String,
    prompt: String,
    system: String,
    max_tokens: u32,
    temperature: f32,
) -> Result<String, String> {
    let body = serde_json::json!({
        "model": model,
        "prompt": prompt,
        "system": system,
        "stream": false,
        "options": {
            "num_predict": max_tokens,
            "temperature": temperature
        }
    });

    let response = client()?
        .post(format!("{OLLAMA}/api/generate"))
        .json(&body)
        .send()
        .await
        .map_err(|error| format!("O Ollama não respondeu: {error}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let detail = response.text().await.unwrap_or_default();
        return Err(format!("O Ollama respondeu {status}: {detail}"));
    }

    let payload: serde_json::Value = response
        .json()
        .await
        .map_err(|error| format!("Resposta inesperada do Ollama: {error}"))?;

    Ok(payload
        .get("response")
        .and_then(|value| value.as_str())
        .unwrap_or_default()
        .trim()
        .to_string())
}

/// Pedidos de IA em andamento, para o botão de cancelar. Um `static` evita
/// depender de estado gerenciado dentro de comando assíncrono.
static AI_RUNNING: Mutex<Option<HashMap<String, Arc<AtomicBool>>>> = Mutex::new(None);

fn ai_running() -> &'static Mutex<Option<HashMap<String, Arc<AtomicBool>>>> {
    &AI_RUNNING
}

/// Gera a continuação em pedaços: cada trecho chega pelo evento `ai:chunk`,
/// com `ai:done`, `ai:cancelled` ou `ai:error` no fim.
#[tauri::command]
async fn ai_generate_stream(
    app: tauri::AppHandle,
    id: String,
    model: String,
    prompt: String,
    system: String,
    max_tokens: u32,
    temperature: f32,
) -> Result<(), String> {
    use tauri::Emitter;

    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut running) = ai_running().lock() {
        running
            .get_or_insert_with(HashMap::new)
            .insert(id.clone(), cancel.clone());
    }

    let outcome = stream_generation(&app, &id, &cancel, &model, &prompt, &system, max_tokens, temperature).await;

    if let Ok(mut running) = ai_running().lock() {
        if let Some(list) = running.as_mut() {
            list.remove(&id);
        }
    }

    if cancel.load(Ordering::Relaxed) {
        let _ = app.emit("ai:cancelled", serde_json::json!({ "id": id }));
        return Ok(());
    }
    match outcome {
        Ok(()) => Ok(()),
        Err(error) => {
            let _ = app.emit("ai:error", serde_json::json!({ "id": id, "error": error }));
            Err(error)
        }
    }
}

#[allow(clippy::too_many_arguments)]
async fn stream_generation(
    app: &tauri::AppHandle,
    id: &str,
    cancel: &AtomicBool,
    model: &str,
    prompt: &str,
    system: &str,
    max_tokens: u32,
    temperature: f32,
) -> Result<(), String> {
    use tauri::Emitter;

    let body = serde_json::json!({
        "model": model,
        "prompt": prompt,
        "system": system,
        "stream": true,
        "options": {
            "num_predict": max_tokens,
            "temperature": temperature
        }
    });

    let mut response = client()?
        .post(format!("{OLLAMA}/api/generate"))
        .json(&body)
        .send()
        .await
        .map_err(|error| format!("O Ollama não respondeu: {error}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let detail = response.text().await.unwrap_or_default();
        return Err(format!("O Ollama respondeu {status}: {detail}"));
    }

    /* O Ollama manda um JSON por linha; o buffer guarda a linha incompleta. */
    let mut buffer = String::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| format!("A resposta do Ollama foi interrompida: {error}"))?
    {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(index) = buffer.find('\n') {
            let line: String = buffer.drain(..=index).collect();
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let Ok(value) = serde_json::from_str::<serde_json::Value>(line) else {
                continue;
            };
            if let Some(text) = value.get("response").and_then(|item| item.as_str()) {
                if !text.is_empty() {
                    let _ = app.emit("ai:chunk", serde_json::json!({ "id": id, "chunk": text }));
                }
            }
            if value.get("done").and_then(|item| item.as_bool()).unwrap_or(false) {
                let _ = app.emit("ai:done", serde_json::json!({ "id": id }));
            }
        }
    }
    Ok(())
}

/// Pede para a geração em andamento parar no próximo pedaço.
#[tauri::command]
fn ai_cancel(id: String) {
    if let Ok(running) = ai_running().lock() {
        if let Some(list) = running.as_ref() {
            if let Some(flag) = list.get(&id) {
                flag.store(true, Ordering::Relaxed);
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            load_workspace,
            save_workspace,
            load_wordbook,
            save_wordbook,
            load_secrets,
            save_secrets,
            sync_projects,
            delete_project_folder,
            storage_dir,
            read_text_file,
            read_file_base64,
            write_attachment_file,
            delete_attachment_file,
            list_folder_files,
            write_text_file,
            open_with_system,
            reveal_in_explorer,
            skills_root,
            list_skills,
            read_skill,
            delete_skill,
            import_skill,
            write_skill_files,
            search_remote_skills,
            popular_remote_skills,
            node_status,
            install_node,
            install_skill,
            preview_skill,
            ai_status,
            ai_generate,
            ai_generate_stream,
            ai_cancel
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Open Winlin Prompt");
}
