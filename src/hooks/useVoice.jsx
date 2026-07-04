import { useCallback } from 'react';
let audioContext = new (window.AudioContext || window.webkitAudioContext)();
let source = null;
let streamSources = [];
let streamNextTime = 0;
let isStreaming = false;

function stopStreamSources() {
    streamSources.forEach((item) => {
        try {
            item.stop();
        } catch {}
        item.disconnect();
    });
    streamSources = [];
    streamNextTime = 0;
    isStreaming = false;
}

function pcm16ToFloat32(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const samples = new Float32Array(Math.floor(bytes.length / 2));

    for (let i = 0; i < samples.length; i += 1) {
        const value = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
        const signed = value >= 0x8000 ? value - 0x10000 : value;
        samples[i] = signed / 0x8000;
    }

    return samples;
}

export const useVoice = () => {
    const playOrStop = useCallback((data) => {
        if (source || isStreaming) {
            // 如果正在播放，停止播放
            if (source) {
                source.stop();
                source.disconnect();
            }
            stopStreamSources();
            source = null;
        } else {
            // 如果没在播放，开始播放
            audioContext.decodeAudioData(new Uint8Array(data).buffer, (buffer) => {
                source = audioContext.createBufferSource();
                source.buffer = buffer;
                source.connect(audioContext.destination);
                source.start();
                source.onended = () => {
                    source.disconnect();
                    source = null;
                };
            });
        }
    });

    playOrStop.startPcm16Stream = (sampleRate = 24000) => {
        if (source) {
            source.stop();
            source.disconnect();
            source = null;
        }
        stopStreamSources();
        streamNextTime = audioContext.currentTime + 0.05;
        isStreaming = true;
    };

    playOrStop.playPcm16Chunk = (data, sampleRate = 24000) => {
        if (!data || data.length === 0) {
            return;
        }

        if (!isStreaming) {
            playOrStop.startPcm16Stream(sampleRate);
        }

        const samples = pcm16ToFloat32(data);
        const buffer = audioContext.createBuffer(1, samples.length, sampleRate);
        buffer.copyToChannel(samples, 0);

        const chunkSource = audioContext.createBufferSource();
        chunkSource.buffer = buffer;
        chunkSource.connect(audioContext.destination);

        const startAt = Math.max(streamNextTime, audioContext.currentTime + 0.01);
        chunkSource.start(startAt);
        streamNextTime = startAt + buffer.duration;
        streamSources.push(chunkSource);
        chunkSource.onended = () => {
            chunkSource.disconnect();
            streamSources = streamSources.filter((item) => item !== chunkSource);
            if (streamSources.length === 0 && audioContext.currentTime >= streamNextTime) {
                isStreaming = false;
            }
        };
    };

    playOrStop.stopPcm16Stream = stopStreamSources;

    return playOrStop;
};
