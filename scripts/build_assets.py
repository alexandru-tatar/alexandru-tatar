#!/usr/bin/env python3
"""Builds the animated SVGs, the clickable stops in README.md and the game world.

    uv run --with fonttools scripts/build_assets.py

All text is converted to outlines, because GitHub serves SVGs as sandboxed
images that cannot load fonts. Animation is CSS only and is switched off for
visitors who prefer reduced motion. Every graphic is complete without it.

Logos in icons.json come from Simple Icons (CC0). Technologies without a logo
there get a monogram.
"""
import json
import math
import random
import re
import tempfile
import urllib.request
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets"
ICONS = json.loads((Path(__file__).parent / "icons.json").read_text())
FONT_URL = "https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/Barlow-{}.ttf"


class Face:
    """Barlow (SIL Open Font License), downloaded once and cached."""

    def __init__(self, weight):
        cached = Path(tempfile.gettempdir()) / f"Barlow-{weight}.ttf"
        if not cached.exists():
            urllib.request.urlretrieve(FONT_URL.format(weight), cached)
        self.font = TTFont(cached)
        self.glyphs = self.font.getGlyphSet()
        self.cmap = self.font.getBestCmap()
        self.upm = self.font["head"].unitsPerEm

    def width(self, text, size):
        return sum(self.glyphs[self.cmap[ord(c)]].width for c in text) * size / self.upm

    def path(self, text, x, y, size, anchor="start"):
        x -= self.width(text, size) * {"start": 0, "middle": 0.5, "end": 1}[anchor]
        scale = size / self.upm
        pen = SVGPathPen(self.glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        for c in text:
            glyph = self.glyphs[self.cmap[ord(c)]]
            glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
            x += glyph.width * scale
        return pen.getCommands()


BOLD, SEMI = Face("Bold"), Face("SemiBold")


def svg(w, h, label, css, body):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        f'role="img" aria-label="{label}"><title>{label}</title><style>{css}'
        "@media (prefers-reduced-motion:reduce){*{animation:none!important}.train{display:none}}"
        f"</style>{body}</svg>\n"
    )


# line -> (colour, name)
LINES = {
    "web": ("#5b95ff", "Frontend"), "node": ("#3cc585", "Node backend"),
    "api": ("#b48af0", "APIs and messaging"), "java": ("#ff7259", "Java backend"),
    "python": ("#35c3d6", "Python backend"), "id": ("#f473b5", "Identity"),
    "ops": ("#f5b93d", "Infrastructure"),
}

# ---------------------------------------------------------------- split-flap

BOARD, TILE, TILE_EDGE = "#121417", "#24282d", "#0b0c0e"
IVORY, AMBER = "#f5f1e6", "#ffc233"
FACTS = [
    ("BUSINESS", "INFORMATICS, HKA"),
    ("WORKING STUDENT", "DACHSER SE"),
    ("SIDE PROJECTS", "AFTER HOURS"),
]
SHUFFLE = "ABCDEFGHIKLMNOPRSTUVXYZ"
FLIPS = 3  # random letters shown between two facts


class Flaps:
    def __init__(self):
        self.rng = random.Random(7)
        self.defs, self.body, self.ids = [], [], {}

    def glyph(self, char, size, height):
        key = (char, size)
        if key not in self.ids:
            self.ids[key] = f"g{len(self.ids)}"
            d = BOLD.path(char, 0, height / 2 + size * 0.35, size, "middle")
            self.defs.append(f'<path id="{self.ids[key]}" d="{d}"/>')
        return self.ids[key]

    def row(self, states, x, y, w, h, gap, size, cls, delay):
        """One row of tiles. states: equally long strings the row steps through."""
        for i in range(len(states[0])):
            cx = x + i * (w + gap)
            clip = f"c{len(self.defs)}"
            self.defs.append(f'<clipPath id="{clip}"><rect width="{w}" height="{h}" rx="{w * .09:.1f}"/></clipPath>')
            strip = []
            for s in states:
                if strip:
                    # blank tiles that stay blank do not flutter
                    quiet = strip[-1] == " " and s[i] == " "
                    strip += [" " if quiet else self.rng.choice(SHUFFLE) for _ in range(FLIPS)]
                strip.append(s[i])
            uses = "".join(
                f'<use href="#{self.glyph(c, size, h)}" x="{w / 2}" y="{n * h}"/>'
                for n, c in enumerate(strip) if c != " "
            )
            self.body.append(
                f'<g transform="translate({cx:.1f} {y})" clip-path="url(#{clip})">'
                f'<rect width="{w}" height="{h}" fill="{TILE}"/>'
                f'<g class="{cls}" style="animation-delay:{delay + i * 0.05:.2f}s">{uses}</g>'
                f'<rect width="{w}" height="{h / 2}" fill="#fff" opacity=".045"/>'
                f'<rect y="{h / 2 - 1}" width="{w}" height="2" fill="{TILE_EDGE}"/></g>'
            )

    def name(self, text, *geometry, delay=0.0):
        noise = ["".join(" " if c == " " else self.rng.choice(SHUFFLE) for c in text) for _ in range(3)]
        self.row([*noise, text], *geometry, "name", delay)


def flap_css(name_h, fact_h):
    steps = 3 * (FLIPS + 1)
    css = f".name{{fill:{IVORY};transform:translateY(-{steps * name_h}px);animation:name 1.3s steps({steps}) both}}"
    css += f"@keyframes name{{from{{transform:translateY(0)}}to{{transform:translateY(-{steps * name_h}px)}}}}"
    css += f".fact{{fill:{AMBER};animation:fact 15s infinite both}}@keyframes fact{{"
    for n in range(3):
        here, there = n * (FLIPS + 1) * fact_h, (n + 1) * (FLIPS + 1) * fact_h
        start = n * 100 / 3
        css += f"{start:.2f}%{{transform:translateY(-{here}px)}}"
        css += f"{start + 30:.2f}%{{transform:translateY(-{here}px);animation-timing-function:steps({FLIPS + 1})}}"
        if n == 2:
            css += f"100%{{transform:translateY(-{there}px)}}"
    return css + "}"


def hero(mobile):
    f = Flaps()
    if mobile:
        w, h = 440, 344
        f.name("ALEXANDRU", 22, 26, 40, 68, 4.5, 50)
        f.name("TATAR    ", 22, 102, 40, 68, 4.5, 50, delay=0.3)
        fact_h = 38
        rows = [[a.ljust(16) for a, _ in FACTS], [b.ljust(16) for _, b in FACTS]]
        for n, states in enumerate(rows):
            f.row(states + states[:1], 22, 206 + n * 44, 22.2, fact_h, 2.7, 22, "fact", 1.2 + n * 0.3)
        css = flap_css(68, fact_h)
    else:
        w, h = 1000, 304
        f.name("ALEXANDRU TATAR", 36, 36, 57, 108, 5.2, 76)
        fact_h = 50
        states = [f"{a} {b}" if n == 0 else f"{a}, {b}" for n, (a, b) in enumerate(FACTS)]
        states = [s.ljust(27) for s in states]
        f.row(states + states[:1], 36, 178, 31, fact_h, 3.4, 30, "fact", 1.2)
        css = flap_css(108, fact_h)
    label = ("Alexandru Tatar. Business Informatics student at Hochschule Karlsruhe, "
             "working student at DACHSER SE, side projects after hours.")
    body = f'<rect width="{w}" height="{h}" rx="14" fill="{BOARD}"/>' + "".join(f.body)
    x0, x1 = (22, w - 22) if mobile else (36, w - 36)
    length = x1 - x0
    for n, (color, _) in enumerate(LINES.values()):
        y = h - 46 + n * 5
        body += (f'<path class="rail" d="M{x0} {y}H{x1}" stroke="{color}" style="animation-delay:{n * .12:.2f}s"/>'
                 f'<path class="train" d="M{x0} {y}H{x1}" style="animation-duration:{4.2 + n * 1.3 % 3:.1f}s;'
                 f'animation-delay:{1.8 + n * .35:.2f}s"/>')
    css += (f".rail{{fill:none;stroke-width:3;stroke-dasharray:{length};animation:rail 1.6s cubic-bezier(.6,0,.2,1) both}}"
            f"@keyframes rail{{from{{stroke-dashoffset:{length}}}}}"
            f".train{{fill:none;stroke:#fff;stroke-width:3;stroke-dasharray:46 {length + 60};stroke-dashoffset:50;"
            f"animation:dash 5s linear infinite both}}@keyframes dash{{from{{stroke-dashoffset:50}}to{{stroke-dashoffset:-{length}}}}}")
    return svg(w, h, label, css, f"<defs>{''.join(f.defs)}</defs>{body}")


# --------------------------------------------------------------------- logos

COLOR_FIX = {  # official colours that vanish on ivory, or are plain black
    "React": "#149eca", "Angular": "#dd0031", "Java": "#e76f00", "Ruff": "#261230", "n8n": "#ea4b71",
}
MONOGRAMS = {
    "REST": "{ }", "gRPC": "gRPC", "WebDAV": "DAV", "JasperReports": "JR",
    "Shibboleth": "Sh", "SAML": "SAML", "LDAP": "LDAP", "Gitleaks": "GL",
}


def logo(name, x, y, size):
    """Logo or monogram centred on (x, y)."""
    if name in ICONS:
        icon = ICONS[name]
        return (f'<path fill="{COLOR_FIX.get(name, icon["color"])}" transform="translate({x - size / 2:.1f} '
                f'{y - size / 2:.1f}) scale({size / 24:.3f})" d="{icon["path"]}"/>')
    text = MONOGRAMS[name]
    fs = min(size, size * 1.25 / BOLD.width(text, 1))
    return f'<path fill="{BOARD}" d="{BOLD.path(text, x, y + fs * 0.35, fs, "middle")}"/>'


# ----------------------------------------------------------------- stack map

# routes: line -> list of polylines; stations: name -> (x, y, label position)
DESKTOP = dict(
    size=(1000, 1060), font=17, radii=(21, 27), legend=[(462, 338, list(LINES))],
    routes={
        "web": [[(80, 90), (920, 90)]],
        "node": [[(80, 90), (80, 180), (140, 240), (670, 240), (850, 420)]],
        "api": [[(330, 240), (330, 730)]],
        "java": [[(80, 600), (670, 600), (850, 420), (935, 420)], [(630, 600), (820, 600)]],
        "python": [[(80, 730), (860, 730), (920, 790), (920, 980)]],
        "id": [[(330, 730), (330, 790), (390, 850), (830, 850)]],
        "ops": [[(920, 980), (100, 980)]],
    },
    stations={
        "TypeScript": (80, 90, "up"), "React": (190, 90, "up"), "Angular": (290, 90, "up"),
        "Next.js": (390, 90, "up"), "Vite": (485, 90, "up"), "Tailwind": (585, 90, "up"),
        "Storybook": (695, 90, "up"), "Jest": (805, 90, "up"), "Playwright": (920, 90, "up"),
        "Node.js": (170, 240, "up"), "Bun": (245, 240, "up"), "NestJS": (330, 240, "up"),
        "Express": (430, 240, "up"), "Prisma": (525, 240, "up"), "Redis": (620, 240, "up"),
        "REST": (330, 305, "right"), "GraphQL": (330, 362, "right"), "gRPC": (330, 419, "right"),
        "RabbitMQ": (330, 476, "right"), "WebDAV": (330, 533, "right"),
        "Java": (80, 600, "up"), "Gradle": (165, 600, "up"), "Maven": (245, 600, "up"),
        "Spring Boot": (330, 600, "corner"), "Hibernate": (455, 600, "up"),
        "Flyway": (545, 600, "up"), "Liquibase": (630, 600, "up"),
        "JasperReports": (820, 600, "right"),
        "PostgreSQL": (850, 420, "left"), "MSSQL": (935, 420, "up"),
        "Python": (80, 730, "up"), "uv": (165, 730, "up"), "Ruff": (245, 730, "up"),
        "FastAPI": (330, 730, "corner"), "pytest": (455, 730, "up"),
        "Jinja2": (545, 730, "up"), "SQLite": (630, 730, "up"),
        "OIDC": (430, 850, "down"), "Keycloak": (530, 850, "down"),
        "Shibboleth": (640, 850, "down"), "SAML": (740, 850, "down"), "LDAP": (830, 850, "down"),
        "Docker": (920, 980, "down"), "nginx": (810, 980, "down"),
        "GitHub Actions": (685, 980, "down"), "GitLab CI": (560, 980, "down"),
        "Azure": (445, 980, "down"), "Prometheus": (325, 980, "down"),
        "Grafana": (205, 980, "down"), "n8n": (100, 980, "down"),
    },
)
MOBILE = dict(
    size=(514, 1385), font=17, radii=(18, 23),
    legend=[(40, 1285, ["web", "node", "java", "python"]), (270, 1285, ["api", "id", "ops"])],
    routes={
        "web": [[(40, 60), (40, 447)]],
        "node": [[(40, 60), (195, 60), (235, 100), (235, 200), (372, 337), (372, 827)]],
        "api": [[(235, 200), (235, 525), (64, 696), (64, 780)]],
        "java": [[(40, 525), (235, 525), (235, 690), (372, 827), (372, 887)], [(235, 690), (235, 745)]],
        "python": [[(64, 780), (64, 1190)]],
        "id": [[(64, 780), (150, 780), (200, 830), (200, 1100)]],
        "ops": [[(64, 1190), (285, 1190), (345, 1130), (345, 945)]],
    },
    stations={
        "TypeScript": (40, 60, "up-start"), "React": (40, 118, "right"), "Angular": (40, 165, "right"),
        "Next.js": (40, 212, "right"), "Vite": (40, 259, "right"), "Tailwind": (40, 306, "right"),
        "Storybook": (40, 353, "right"), "Jest": (40, 400, "right"), "Playwright": (40, 447, "right"),
        "Node.js": (145, 60, "down"), "Bun": (235, 134, "right"), "NestJS": (235, 200, "right"),
        "Express": (372, 385, "right"), "Prisma": (372, 440, "right"), "Redis": (372, 590, "right"),
        "GraphQL": (235, 277, "left"), "RabbitMQ": (235, 324, "left"), "gRPC": (235, 371, "left"),
        "WebDAV": (235, 418, "left"), "REST": (235, 465, "left"),
        "Java": (40, 525, "up"), "Gradle": (103, 525, "up"), "Maven": (166, 525, "up"),
        "Spring Boot": (235, 525, "right"), "Hibernate": (235, 588, "right"),
        "Flyway": (235, 639, "right"), "Liquibase": (235, 690, "right"),
        "JasperReports": (235, 745, "down"),
        "PostgreSQL": (372, 827, "right"), "MSSQL": (372, 887, "right"),
        "FastAPI": (64, 780, "corner"), "Python": (64, 872, "right"), "uv": (64, 922, "right"),
        "Ruff": (64, 972, "right"), "pytest": (64, 1022, "right"), "Jinja2": (64, 1072, "right"),
        "SQLite": (64, 1122, "right"),
        "OIDC": (200, 884, "right"), "Keycloak": (200, 938, "right"),
        "Shibboleth": (200, 992, "right"), "SAML": (200, 1046, "right"), "LDAP": (200, 1100, "right"),
        "Docker": (64, 1190, "down"), "nginx": (155, 1190, "down"), "n8n": (243, 1190, "down"),
        "GitHub Actions": (345, 1125, "right"), "GitLab CI": (345, 1080, "right"),
        "Azure": (345, 1035, "right"), "Prometheus": (345, 990, "right"), "Grafana": (345, 945, "right"),
    },
)
INTERCHANGES = {"TypeScript", "NestJS", "Spring Boot", "PostgreSQL", "FastAPI", "Docker"}
SPEED = 95  # px per second
TRAIN = 34


def rounded(points, radius=26):
    """Polyline with rounded corners -> (path data, dense list of points on it)."""
    d, dense = f"M{points[0][0]} {points[0][1]}", [points[0]]

    def straight(q):
        p = dense[-1]
        n = max(1, int(math.dist(p, q)))
        dense.extend((p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n) for i in range(1, n + 1))

    for a, b, c in zip(points, points[1:], points[2:]):
        def toward(p):
            k = min(radius / math.dist(b, p), 0.5)
            return b[0] + (p[0] - b[0]) * k, b[1] + (p[1] - b[1]) * k
        s, e = toward(a), toward(c)
        d += f"L{s[0]:.1f} {s[1]:.1f}Q{b[0]} {b[1]} {e[0]:.1f} {e[1]:.1f}"
        straight(s)
        for i in range(1, 21):
            t = i / 20
            dense.append(tuple((1 - t) ** 2 * s[k] + 2 * t * (1 - t) * b[k] + t * t * e[k] for k in (0, 1)))
    straight(points[-1])
    return d + f"L{points[-1][0]} {points[-1][1]}", dense


def pulse(name, fraction):
    """Ring keyframes: fires when the train passes on its way out and back."""
    out, back = fraction * 50, 100 - fraction * 50
    frames = {0.0: "opacity:0", 100.0: "opacity:0"}
    for p in {round(out, 2), round(back, 2)}:
        frames[max(0.0, p - 0.05)] = "opacity:0;transform:scale(1)"
        frames[p if p < 100 else 99.95] = "opacity:1;transform:scale(1)"
        frames[min(100.0, p + 6)] = "opacity:0;transform:scale(1.75)"
    return f"@keyframes {name}{{" + "".join(f"{k:g}%{{{v}}}" for k, v in sorted(frames.items())) + "}"


def stack_map(layout):
    size, (small, large) = layout["font"], layout["radii"]
    w, h = layout["size"]
    tracks, trains, rings, stops, css = [], [], [], [], ""
    for n, (key, routes) in enumerate(layout["routes"].items()):
        color = LINES[key][0]
        for m, points in enumerate(routes):
            d, dense = rounded(points)
            arc = [0.0]
            for p, q in zip(dense, dense[1:]):
                arc.append(arc[-1] + math.dist(p, q))
            length = arc[-1]
            tracks.append(
                f'<path class="halo" d="{d}" stroke="{color}"/>'
                f'<path class="line" d="{d}" stroke="{color}" '
                f'style="--l:{length:.0f};animation-delay:{0.25 * n + m:.2f}s"/>')
            if m:
                continue
            period, start = 2 * length / SPEED, 2.8 + n * 0.5
            trains.append("".join(
                f'<path class="train {cls}" d="{d}" stroke-dasharray="{TRAIN} {length + 90:.0f}" '
                f'style="--e:{TRAIN - length:.0f};animation-duration:{period / 2:.2f}s,.4s;'
                f'animation-delay:{start:.1f}s,{start:.1f}s"/>' for cls in ("glow", "body")))
            for i, (name, (x, y, _)) in enumerate(layout["stations"].items()):
                near = min(range(len(dense)), key=lambda j: math.dist(dense[j], (x, y)))
                if math.dist(dense[near], (x, y)) > 8:
                    continue
                r = large if name in INTERCHANGES else small
                fraction = min(1, max(0, (arc[near] - TRAIN / 2) / (length - TRAIN)))
                css += pulse(f"p{n}-{i}", fraction)
                rings.append(
                    f'<circle class="ring" cx="{x}" cy="{y}" r="{r}" stroke="{color}" '
                    f'style="animation:p{n}-{i} {period:.2f}s linear {start:.1f}s infinite backwards"/>')
    for n, (name, (x, y, pos)) in enumerate(layout["stations"].items()):
        big = name in INTERCHANGES
        r = large if big else small
        off = r + 9
        lx, ly, anchor = {
            "up": (x, y - off, "middle"), "down": (x, y + off + size * 0.7, "middle"),
            "right": (x + off, y + size * 0.35, "start"), "left": (x - off, y + size * 0.35, "end"),
            "corner": (x + 18, y + off + size * 0.7, "start"), "up-start": (x - r, y - off, "start"),
        }[pos]
        own = next(LINES[k][0] for k, names in STOPS.items() if name in names)
        stops.append(
            f'<g class="stop" style="animation-delay:{0.6 + n * 0.045:.2f}s">'
            f'<circle cx="{x}" cy="{y}" r="{r}" fill="{IVORY}" stroke="{"#fff" if big else own}" '
            f'stroke-width="{5 if big else 3.5}"/>{logo(name, x, y, r * 1.12)}'
            f'<path fill="{IVORY}" d="{(BOLD if big else SEMI).path(name, lx, ly, size + big, anchor)}"/></g>')
    legend = ""
    for gx, gy, keys in layout["legend"]:
        for n, key in enumerate(keys):
            y = gy + n * 27
            legend += (f'<path d="M{gx} {y}h26" stroke="{LINES[key][0]}" stroke-width="8" stroke-linecap="round"/>'
                       f'<path fill="{IVORY}" d="{SEMI.path(LINES[key][1], gx + 42, y + 5.5, size - 1)}"/>')
    css += (
        ".halo,.line,.train,.ring{fill:none;stroke-linecap:round;stroke-linejoin:round}"
        ".halo{stroke-width:24;opacity:.13;animation:stop 1.5s 1.5s both}"
        ".line{stroke-width:9;stroke-dasharray:var(--l) calc(var(--l)*2);"
        "animation:draw 1.8s cubic-bezier(.6,0,.2,1) both}"
        "@keyframes draw{from{stroke-dashoffset:var(--l);opacity:0}5%{opacity:1}}"
        ".train{animation:run 10s linear infinite alternate backwards,stop .4s backwards}"
        ".glow{stroke:#fff;stroke-width:19;stroke-opacity:.28}.body{stroke:#fff;stroke-width:8}"
        "@keyframes run{from{stroke-dashoffset:0}to{stroke-dashoffset:var(--e)}}"
        ".ring{stroke-width:5;opacity:0;transform-box:fill-box;transform-origin:center}"
        ".stop{transform-box:fill-box;transform-origin:center;animation:pop .5s cubic-bezier(.2,.9,.3,1.2) both}"
        "@keyframes pop{from{opacity:0;transform:scale(.6)}}@keyframes stop{from{opacity:0}}"
    )
    label = "Tech stack drawn as a transit map: " + ", ".join(layout["stations"])
    body = (f'<defs><pattern id="dots" width="25" height="25" patternUnits="userSpaceOnUse">'
            f'<circle cx="12.5" cy="12.5" r="1" fill="#fff" opacity=".07"/></pattern></defs>'
            f'<rect width="{w}" height="{h}" rx="14" fill="{BOARD}"/><rect width="{w}" height="{h}" rx="14" fill="url(#dots)"/>')
    return svg(w, h, label, css, body + "".join(tracks + trains + rings + stops) + legend)


# ----------------------------------------------------------- clickable stops

STOPS = {
    "web": ["TypeScript", "React", "Angular", "Next.js", "Vite", "Tailwind", "Storybook", "Jest", "Playwright", "ESLint"],
    "node": ["Node.js", "Bun", "NestJS", "Express", "Nunjucks", "Prisma", "Redis"],
    "api": ["REST", "GraphQL", "gRPC", "RabbitMQ", "WebDAV"],
    "java": ["Java", "Gradle", "Maven", "Spring Boot", "Hibernate", "Flyway", "Liquibase", "JasperReports",
             "PostgreSQL", "MSSQL"],
    "python": ["Python", "uv", "Ruff", "FastAPI", "pytest", "Jinja2", "SQLite"],
    "id": ["OIDC", "Keycloak", "Shibboleth", "SAML", "LDAP"],
    "ops": ["Docker", "nginx", "GitHub Actions", "GitLab CI", "Gitleaks", "Azure", "Prometheus", "Grafana", "n8n"],
}
LINKS = {
    "TypeScript": "https://www.typescriptlang.org", "React": "https://react.dev", "Angular": "https://angular.dev",
    "Next.js": "https://nextjs.org", "Vite": "https://vite.dev", "Tailwind": "https://tailwindcss.com",
    "Storybook": "https://storybook.js.org", "Jest": "https://jestjs.io", "Playwright": "https://playwright.dev",
    "ESLint": "https://eslint.org", "Node.js": "https://nodejs.org", "Bun": "https://bun.sh",
    "NestJS": "https://nestjs.com", "Express": "https://expressjs.com",
    "Nunjucks": "https://mozilla.github.io/nunjucks/", "Prisma": "https://www.prisma.io", "Redis": "https://redis.io",
    "REST": "https://developer.mozilla.org/en-US/docs/Glossary/REST", "GraphQL": "https://graphql.org",
    "gRPC": "https://grpc.io", "RabbitMQ": "https://www.rabbitmq.com",
    "WebDAV": "https://developer.mozilla.org/en-US/docs/Glossary/WebDAV", "Java": "https://dev.java",
    "Gradle": "https://gradle.org", "Maven": "https://maven.apache.org",
    "Spring Boot": "https://spring.io/projects/spring-boot", "Hibernate": "https://hibernate.org",
    "Flyway": "https://github.com/flyway/flyway", "Liquibase": "https://www.liquibase.com",
    "JasperReports": "https://github.com/Jaspersoft/jasperreports", "PostgreSQL": "https://www.postgresql.org",
    "MSSQL": "https://learn.microsoft.com/en-us/sql/sql-server/", "Python": "https://www.python.org",
    "uv": "https://docs.astral.sh/uv/", "Ruff": "https://docs.astral.sh/ruff/",
    "FastAPI": "https://fastapi.tiangolo.com", "pytest": "https://docs.pytest.org",
    "Jinja2": "https://jinja.palletsprojects.com", "SQLite": "https://www.sqlite.org",
    "OIDC": "https://openid.net/developers/how-connect-works/", "Keycloak": "https://www.keycloak.org",
    "Shibboleth": "https://www.shibboleth.net", "SAML": "https://en.wikipedia.org/wiki/SAML_2.0",
    "LDAP": "https://ldap.com", "Docker": "https://www.docker.com", "nginx": "https://nginx.org",
    "GitHub Actions": "https://github.com/features/actions", "GitLab CI": "https://docs.gitlab.com/ci/",
    "Gitleaks": "https://github.com/gitleaks/gitleaks", "Azure": "https://azure.microsoft.com",
    "Prometheus": "https://prometheus.io", "Grafana": "https://grafana.com", "n8n": "https://n8n.io",
}


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def tile(name, color, n):
    """Flap tile with a logo that drops in, then gets a light sweep along its line colour."""
    size = min(17, 120 / SEMI.width(name, 1))
    css = (
        f".card{{transform-origin:66px 0;animation:drop .55s {n * .07:.2f}s cubic-bezier(.3,1.4,.5,1) both}}"
        "@keyframes drop{from{transform:scaleY(0)}}"
        f".beam{{stroke-dasharray:30 200;stroke-dashoffset:32;animation:beam 4s {1 + n * .25:.2f}s linear infinite both}}"
        "@keyframes beam{from{stroke-dashoffset:32}45%,to{stroke-dashoffset:-134}}"
        f".ring{{transform-origin:66px 54px;opacity:0;animation:ring 4s {1 + n * .25:.2f}s ease-out infinite}}"
        "@keyframes ring{0%,18%{opacity:0;transform:scale(1)}20%{opacity:.9}45%,to{opacity:0;transform:scale(1.4)}}"
    )
    body = (
        f'<clipPath id="c"><rect width="132" height="132" rx="12"/></clipPath><g class="card" clip-path="url(#c)">'
        f'<rect width="132" height="132" fill="{TILE}"/><rect width="132" height="54" fill="#fff" opacity=".045"/>'
        f'<rect y="53" width="132" height="2" fill="{TILE_EDGE}"/>'
        f'<circle class="ring" cx="66" cy="54" r="34" fill="none" stroke="{color}" stroke-width="4"/>'
        f'<circle cx="66" cy="54" r="34" fill="{IVORY}" stroke="{color}" stroke-width="4"/>{logo(name, 66, 54, 38)}'
        f'<path fill="{IVORY}" d="{SEMI.path(name, 66, 113, size, "middle")}"/>'
        f'<path d="M0 129.5H132" stroke="{color}" stroke-width="5"/>'
        f'<path class="train beam" d="M0 129.5H132" stroke="#fff" stroke-width="5"/></g>')
    return svg(132, 132, name, css, body)


def sign(key):
    """Line sign used as the summary of a collapsible section."""
    color, name = LINES[key]
    w = round(BOLD.width(name, 19) + 62)
    body = (f'<rect width="{w}" height="36" rx="18" fill="{color}"/>'
            f'<circle cx="20" cy="18" r="8" fill="{IVORY}" stroke="{BOARD}" stroke-width="4"/>'
            f'<path fill="{BOARD}" d="{BOLD.path(name, 40, 24.8, 19)}"/>')
    return svg(w, 36, name, "", body)


def readme_stops():
    # <picture> keeps GitHub from linking the sign to its file, which would block the toggle
    out = []
    for key, names in STOPS.items():
        links = "\n".join(
            f'<a href="{LINKS[name]}"><img src="assets/stops/{slug(name)}.svg" width="92" alt="{name}"></a>'
            for name in names)
        out.append(f'<details>\n<summary><picture><img src="assets/lines/{key}.svg" height="30" align="middle" '
                   f'alt="{LINES[key][1]}"></picture> &nbsp;{len(names)} stops</summary>\n<br>\n{links}\n<br><br>\n</details>')
    return "\n\n".join(out)


# --------------------------------------------------------------- game world

HIDDEN = {"ESLint": (965, 265), "Nunjucks": (60, 335), "Gitleaks": (150, 855)}  # off-road stops


def world():
    """The transit map as data: docs/game.js turns its lines into roads."""
    places = DESKTOP["stations"] | {name: (x, y, "down") for name, (x, y) in HIDDEN.items()}
    stations = []
    for name, (x, y, label) in places.items():
        icon = ICONS.get(name)
        stations.append({
            "name": name, "x": x, "y": y, "label": label, "line": next(k for k, names in STOPS.items() if name in names),
            "url": LINKS[name], "big": name in INTERCHANGES, "hidden": name in HIDDEN,
            **({"icon": icon["path"], "color": COLOR_FIX.get(name, icon["color"])} if icon
               else {"text": MONOGRAMS[name]}),
        })
    return {
        "lines": {k: {"color": c, "name": n} for k, (c, n) in LINES.items()},
        "routes": [{"line": k, "points": points, "path": rounded(points)[0]}
                   for k, routes in DESKTOP["routes"].items() for points in routes],
        "stations": stations,
    }


if __name__ == "__main__":
    files = {"hero.svg": hero(False), "hero-mobile.svg": hero(True),
             "stack.svg": stack_map(DESKTOP), "stack-mobile.svg": stack_map(MOBILE)}
    for key, names in STOPS.items():
        files[f"lines/{key}.svg"] = sign(key)
        for n, name in enumerate(names):
            files[f"stops/{slug(name)}.svg"] = tile(name, LINES[key][0], n)
    for name, content in files.items():
        (OUT / name).parent.mkdir(parents=True, exist_ok=True)
        (OUT / name).write_text(content)
    (ROOT / "docs" / "world.json").write_text(json.dumps(world(), separators=(",", ":")))
    readme = ROOT / "README.md"
    start, end = "<!-- stops:start -->", "<!-- stops:end -->"
    before, rest = readme.read_text().split(start)
    readme.write_text(f"{before}{start}\n{readme_stops()}\n{end}{rest.split(end)[1]}")
    print(f"{len(files)} files, {sum(map(len, files.values())) / 1024:.0f} KB")
