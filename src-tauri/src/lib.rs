use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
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

/// Devolve o workspace salvo (ou `null` na primeira execução).
#[tauri::command]
fn load_workspace(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = workspace_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|error| format!("Não foi possível ler o workspace: {error}"))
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
    write_atomic(&workspace_path(&app)?, &contents)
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
            sync_projects,
            delete_project_folder,
            storage_dir,
            read_text_file,
            read_file_base64,
            list_folder_files,
            write_text_file,
            open_with_system,
            reveal_in_explorer,
            ai_status,
            ai_generate
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Open Winlin Prompt");
}
