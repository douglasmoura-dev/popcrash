"""Narração do Reel (Kokoro, voz pm_alex) com uma base musical baixa, sintetizada aqui (sem direito autoral de terceiros).

Uso: python voz.py falas.json saida.wav tempos.json  (REEL_VOZ_DIR = pasta com kokoro-v1.0.onnx e voices-v1.0.bin)
"""
import json
import os
import re
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

SR = 24000
PAUSA = 0.16
FIM = 0.9
# Nomes que a voz lê errado em português.
FALAS = [(r"\bPlayStation\b", "Pleistêixon"), (r"\bXbox\b", "Équis bóx"), (r"\bGTA\b", "gê tê á"), (r"\bNetflix\b", "Nétflix"),
         (r"\bSteam\b", "Istim"), (r"\bNintendo Switch\b", "Nintendo Suítch"), (r"\bRockstar\b", "Róquistar"), (r"\bUS\$ ?([\d.,]+( (mil|milhões|bilhões))?)", r"\1 de dólares"),
         (r"\bR\$ ?([\d.,]+( (mil|milhões|bilhões))?)", r"\1 reais"), (r"(\d)\.(\d{3})\b", r"\1\2"), (r"(\d)%", r"\1 por cento")]


def apara(x):
    alto = np.where(np.abs(x) > 0.01)[0]
    return x[max(0, alto[0] - 300):alto[-1] + 900] if len(alto) else x


def base(n):
    """Batida leve e acordes graves em 100 bpm."""
    t = np.arange(n) / SR
    m = np.zeros(n)
    passo = 60 / 100
    acordes = [(110.0, 164.8, 220.0), (87.3, 130.8, 174.6), (130.8, 196.0, 261.6), (98.0, 146.8, 196.0)]
    for i in range(int(t[-1] / passo) + 1):
        a = int(i * passo * SR)
        k = np.arange(min(int(0.3 * SR), n - a)) / SR
        if len(k) == 0:
            break
        m[a:a + len(k)] += 0.5 * np.sin(2 * np.pi * (45 * k + 1.6 * (1 - np.exp(-k / 0.04)))) * np.exp(-k / 0.09)
        for j in (0, 1):
            b = a + int(j * passo / 2 * SR)
            k = np.arange(max(0, min(int(0.35 * SR), n - b))) / SR
            f = acordes[(i // 4) % 4][(i * 2 + j) % 3] * 2
            m[b:b + len(k)] += 0.16 * np.sin(2 * np.pi * f * k) * np.exp(-k / 0.12) * np.minimum(1, k / 0.004)
    return m


def main(entrada, saida, tempos):
    pasta = os.environ.get("REEL_VOZ_DIR", "/opt/reel/voz")
    voz = Kokoro(os.path.join(pasta, "kokoro-v1.0.onnx"), os.path.join(pasta, "voices-v1.0.bin"))
    with open(entrada, encoding="utf-8") as f:
        falas = json.load(f)
    pedacos, marcas, t = [], [], 0.08
    for texto in falas:
        dito = texto
        for de, para in FALAS:
            dito = re.sub(de, para, dito)
        x, sr = voz.create(dito, voice="pm_alex", speed=1.12, lang="pt-br")
        assert sr == SR
        x = apara(x)
        marcas.append({"texto": texto, "ini": round(t, 3), "fim": round(t + len(x) / SR, 3)})
        pedacos.append((int(t * SR), x))
        t += len(x) / SR + PAUSA
    n = int((t + FIM) * SR)
    v = np.zeros(n)
    for i, x in pedacos:
        v[i:i + len(x)] += x
    v *= 0.13 / np.sqrt(np.mean(v[np.abs(v) > 0.02] ** 2))
    m = base(n) * 0.10
    fim = int(1.2 * SR)
    m[-fim:] *= np.linspace(1, 0, fim)
    sf.write(saida, np.tanh((v + m) * 1.1) / 1.1, SR, subtype="PCM_16")
    with open(tempos, "w", encoding="utf-8") as f:
        json.dump({"total": round(n / SR, 3), "falas": marcas}, f, ensure_ascii=False)


main(*sys.argv[1:4])
