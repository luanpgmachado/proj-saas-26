"""Gera os PNGs do PWA (client/public/icons) com o mesmo desenho de scripts/pwa/icone.svg.

Uso, na raiz do repo: python3 scripts/pwa/gerar-icones.py  (precisa do Pillow)
Quadrado sem cantos arredondados e sem transparência: o iOS e o Android aplicam a própria
máscara, e cantos transparentes viram preto no iOS. A casa fica dentro da zona segura de 80%
dos ícones "maskable".
"""
from pathlib import Path

from PIL import Image, ImageDraw

AZUL = (37, 99, 235)  # #2563eb = hsl(221 83% 53%), token --brand
BRANCO = (255, 255, 255)
DESLOCAMENTO_Y = 1.5  # centraliza a casa na vertical (o favicon tem a casa um pouco acima)
CONTORNO = [(8, 22), (8, 13.5), (16, 7), (24, 13.5), (24, 22)]
PORTA = [(12.5, 22), (12.5, 17), (19.5, 17), (19.5, 22)]
ESPESSURA = 2.2
SUPERAMOSTRA = 4

DESTINO = Path("client/public/icons")
SAIDAS = {"apple-touch-icon.png": 180, "icon-192.png": 192, "icon-512.png": 512}


def desenhar(tamanho: int) -> Image.Image:
    grande = tamanho * SUPERAMOSTRA
    escala = grande / 32
    img = Image.new("RGB", (grande, grande), AZUL)
    d = ImageDraw.Draw(img)
    largura = round(ESPESSURA * escala)
    raio = largura / 2
    for caminho in (CONTORNO, PORTA):
        pts = [(x * escala, (y + DESLOCAMENTO_Y) * escala) for x, y in caminho]
        d.line(pts, fill=BRANCO, width=largura, joint="curve")
        for x, y in (pts[0], pts[-1]):  # pontas arredondadas
            d.ellipse((x - raio, y - raio, x + raio, y + raio), fill=BRANCO)
    return img.resize((tamanho, tamanho), Image.LANCZOS)


def main() -> None:
    DESTINO.mkdir(parents=True, exist_ok=True)
    for nome, tamanho in SAIDAS.items():
        desenhar(tamanho).save(DESTINO / nome, optimize=True)
        print(f"{DESTINO / nome} ({tamanho}px)")


if __name__ == "__main__":
    main()
