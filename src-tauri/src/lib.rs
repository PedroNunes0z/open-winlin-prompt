use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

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
#[tauri::command]
fn save_workspace(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    let path = workspace_path(&app)?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, contents).map_err(|error| format!("Falha ao gravar: {error}"))?;
    fs::rename(&temp, &path).map_err(|error| format!("Falha ao confirmar a gravação: {error}"))?;
    Ok(())
}

#[tauri::command]
fn storage_dir(app: tauri::AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.to_string_lossy().to_string())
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
        .invoke_handler(tauri::generate_handler![
            load_workspace,
            save_workspace,
            storage_dir,
            read_text_file,
            read_file_base64,
            list_folder_files,
            write_text_file,
            ai_status,
            ai_generate
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Open Winlin Prompt");
}
