use std::collections::HashMap;

use serde::Deserialize;
use serde_json::{json, Value};
use tauri::Window;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamHttpRequest {
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<Value>,
    event: String,
}

#[tauri::command]
pub async fn stream_http(window: Window, request: StreamHttpRequest) -> Result<(), String> {
    let client = reqwest::Client::new();
    let method = request
        .method
        .as_deref()
        .unwrap_or("GET")
        .parse()
        .map_err(|err| format!("Invalid HTTP method: {err}"))?;
    let mut builder = client.request(method, &request.url);

    if let Some(headers) = request.headers {
        for (key, value) in headers {
            builder = builder.header(key, value);
        }
    }

    if let Some(body) = request.body {
        builder = builder.json(&body);
    }

    let mut response = builder.send().await.map_err(|err| err.to_string())?;
    let status = response.status();

    if !status.is_success() {
        let text = response.text().await.unwrap_or_default();
        let payload = json!({
            "type": "error",
            "status": status.as_u16(),
            "data": text
        });
        window.emit(&request.event, payload).map_err(|err| err.to_string())?;
        return Ok(());
    }

    loop {
        match response.chunk().await {
            Ok(Some(chunk)) => {
                let text = String::from_utf8_lossy(&chunk).to_string();
                let payload = json!({
                    "type": "chunk",
                    "data": text
                });
                window.emit(&request.event, payload).map_err(|err| err.to_string())?;
            }
            Ok(None) => break,
            Err(err) => {
                let payload = json!({
                    "type": "error",
                    "data": err.to_string()
                });
                window.emit(&request.event, payload).map_err(|err| err.to_string())?;
                return Ok(());
            }
        }
    }

    window
        .emit(&request.event, json!({ "type": "done" }))
        .map_err(|err| err.to_string())?;
    Ok(())
}
