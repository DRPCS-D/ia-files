"""
Genera el logo de IA Files: public/logo.svg, public/favicon.svg y los PNG de la PWA
(public/icons/*). La geometría se define una sola vez y se escribe como SVG y como PNG
(con PIL, dibujando a 4x y reduciendo para suavizar bordes).

Uso:  python scripts/generar-logo.py
Requiere Pillow (pip install pillow).

Diseño (cuadrícula de 512): fondo azul de la marca con degradé, una hoja con la esquina
doblada y filas de datos (los archivos) y un destello dorado (la IA).
"""
from pathlib import Path

from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parent.parent
PUBLIC = RAIZ / "public"

AZUL_1 = (0x2B, 0x41, 0x93)  # color de la marca (--primary)
AZUL_2 = (0x41, 0x5F, 0xCF)
BLANCO = (0xFF, 0xFF, 0xFF)
FILAS = (0xD3, 0xDB, 0xF6)
FILA_TITULO = (0x2B, 0x41, 0x93)
PLIEGUE = (0xB4, 0xC3, 0xF0)
DORADO = (0xFF, 0xC2, 0x33)
DORADO_CLARO = (0xFF, 0xE0, 0x8A)

RADIO_FONDO = 112
# Corrimiento del dibujo para centrarlo a ojo (el destello pesa a la derecha).
CENTRADO = (-26, -4)


def hexa(c):
    return "#%02X%02X%02X" % c


# ── Formas: segmentos ("L", punto) o ("Q", control, punto) ──

def hoja():
    x0, y0, x1, y1, r, doblez = 136, 96, 344, 416, 22, 72
    return [
        ("M", (x0 + r, y0)),
        ("L", (x1 - doblez, y0)),
        ("L", (x1, y0 + doblez)),
        ("L", (x1, y1 - r)),
        ("Q", (x1, y1), (x1 - r, y1)),
        ("L", (x0 + r, y1)),
        ("Q", (x0, y1), (x0, y1 - r)),
        ("L", (x0, y0 + r)),
        ("Q", (x0, y0), (x0 + r, y0)),
    ]


def pliegue():
    x1, y0, doblez, r = 344, 96, 72, 14
    return [
        ("M", (x1 - doblez, y0)),
        ("L", (x1 - doblez, y0 + doblez - r)),
        ("Q", (x1 - doblez, y0 + doblez), (x1 - doblez + r, y0 + doblez)),
        ("L", (x1, y0 + doblez)),
    ]


def destello(cx, cy, r, curva=0.16):
    k = r * curva
    return [
        ("M", (cx, cy - r)),
        ("Q", (cx + k, cy - k), (cx + r, cy)),
        ("Q", (cx + k, cy + k), (cx, cy + r)),
        ("Q", (cx - k, cy + k), (cx - r, cy)),
        ("Q", (cx - k, cy - k), (cx, cy - r)),
    ]


def barra(x0, y0, x1, alto):
    r = alto / 2
    return [
        ("M", (x0 + r, y0)),
        ("L", (x1 - r, y0)),
        ("Q", (x1, y0), (x1, y0 + r)),
        ("Q", (x1, y0 + alto), (x1 - r, y0 + alto)),
        ("L", (x0 + r, y0 + alto)),
        ("Q", (x0, y0 + alto), (x0, y0 + r)),
        ("Q", (x0, y0), (x0 + r, y0)),
    ]


# (forma, color) en orden de dibujo, sobre el fondo.
def capas():
    c = [(hoja(), BLANCO), (pliegue(), PLIEGUE)]
    c.append((barra(172, 178, 268, 26), FILA_TITULO))
    for y, x1 in ((236, 308), (282, 290), (328, 250), (374, 226)):
        c.append((barra(172, y, x1, 20), FILAS))
    c.append((destello(356, 338, 92), DORADO))
    c.append((destello(418, 214, 34), DORADO_CLARO))
    return c


def a_svg(forma):
    partes = []
    for seg in forma:
        if seg[0] in ("M", "L"):
            partes.append("%s%g %g" % (seg[0], *seg[1]))
        else:
            partes.append("Q%g %g %g %g" % (*seg[1], *seg[2]))
    return " ".join(partes) + "Z"


def a_poligono(forma, escala, desplazamiento=(0, 0), pasos=24):
    pts = []
    actual = None
    dx, dy = desplazamiento
    for seg in forma:
        if seg[0] in ("M", "L"):
            actual = seg[1]
            pts.append(actual)
        else:
            (cx, cy), (x, y) = seg[1], seg[2]
            x0, y0 = actual
            for i in range(1, pasos + 1):
                t = i / pasos
                pts.append(((1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x,
                            (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y))
            actual = (x, y)
    return [((x + dx) * escala, (y + dy) * escala) for x, y in pts]


# ── SVG ──

def svg():
    formas = "\n".join('  <path d="%s" fill="%s"/>' % (a_svg(f), hexa(col)) for f, col in capas())
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="fondo" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{hexa(AZUL_1)}"/>
      <stop offset="1" stop-color="{hexa(AZUL_2)}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="{RADIO_FONDO}" fill="url(#fondo)"/>
  <g transform="translate({CENTRADO[0]} {CENTRADO[1]})">
{formas}
  </g>
</svg>
"""


# ── PNG ──

def png(tam, redondeado=True, margen=0.0):
    """margen: fracción del lado reservada alrededor del dibujo (iconos maskable)."""
    s = 4
    lado = tam * s
    degrade = Image.new("RGB", (lado, lado))
    px = degrade.load()
    for y in range(lado):
        for x in range(lado):
            t = (x + y) / (2 * (lado - 1))
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(AZUL_1, AZUL_2))
    mascara = Image.new("L", (lado, lado), 0)
    md = ImageDraw.Draw(mascara)
    if redondeado:
        md.rounded_rectangle((0, 0, lado - 1, lado - 1), radius=RADIO_FONDO * lado / 512, fill=255)
    else:
        md.rectangle((0, 0, lado, lado), fill=255)
    img = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    img.paste(degrade, (0, 0), mascara)

    d = ImageDraw.Draw(img)
    escala = lado / 512 * (1 - 2 * margen)
    extra = 512 * margen / (1 - 2 * margen)
    desplazamiento = (CENTRADO[0] + extra, CENTRADO[1] + extra)
    for forma, color in capas():
        d.polygon(a_poligono(forma, escala, desplazamiento), fill=color)
    return img.resize((tam, tam), Image.LANCZOS)


def main():
    contenido = svg()
    (PUBLIC / "logo.svg").write_text(contenido, encoding="utf-8")
    (PUBLIC / "favicon.svg").write_text(contenido, encoding="utf-8")
    iconos = PUBLIC / "icons"
    iconos.mkdir(exist_ok=True)
    png(192).save(iconos / "icon-192.png")
    png(512).save(iconos / "icon-512.png")
    # Maskable: fondo a sangre y el dibujo dentro de la zona segura (80 % central).
    png(512, redondeado=False, margen=0.1).save(iconos / "icon-512-maskable.png")
    # iOS redondea las esquinas por su cuenta.
    png(180, redondeado=False).convert("RGB").save(iconos / "apple-touch-icon.png")
    print("Logo generado en", PUBLIC)


if __name__ == "__main__":
    main()
