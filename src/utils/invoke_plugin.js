import { appCacheDir, appConfigDir, join } from "@tauri-apps/api/path";
import { readBinaryFile, readTextFile } from "@tauri-apps/api/fs";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/tauri";
import Database from "tauri-plugin-sql-api";
import { http } from "@tauri-apps/api";
import CryptoJS from "crypto-js";
import { osType } from "./env";

export async function invoke_plugin(pluginType, pluginName) {
    let configDir = await appConfigDir();
    let cacheDir = await appCacheDir();
    let pluginDir = await join(configDir, "plugins", pluginType, pluginName);
    let entryFile = await join(pluginDir, "main.js");
    let script = await readTextFile(entryFile);
    async function run(cmdName, args) {
        return await invoke("run_binary", {
            pluginType,
            pluginName,
            cmdName,
            args
        });
    }
    async function streamFetch(request, onChunk) {
        const event = `plugin-stream-${Date.now()}-${Math.random().toString(36).slice(2)}`;

        return await new Promise(async (resolve, reject) => {
            let unlisten = null;
            let finished = false;

            try {
                unlisten = await listen(event, (message) => {
                    const payload = message.payload;

                    if (payload.type === "chunk") {
                        onChunk(payload.data);
                        return;
                    }

                    finished = true;
                    unlisten?.();

                    if (payload.type === "error") {
                        reject(payload);
                    } else {
                        resolve();
                    }
                });

                await invoke("stream_http", {
                    request: {
                        ...request,
                        event,
                    },
                });

                if (!finished) {
                    unlisten?.();
                    resolve();
                }
            } catch (error) {
                unlisten?.();
                reject(error);
            }
        });
    }
    const utils = {
        tauriFetch: http.fetch,
        streamFetch,
        http,
        readBinaryFile,
        readTextFile,
        Database,
        CryptoJS,
        run,
        cacheDir, // String
        pluginDir, // String
        osType,// "Windows_NT", "Darwin", "Linux"
    }
    return [eval(`${script} ${pluginType}`), utils];
}
