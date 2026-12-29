"""Builds the material library: downloads CC0 sources, adjusts them, packs and compresses the maps.

Usage: python art/materials/build.py <download folder> [material...]
Runs in the Docker image of art/blender, see docs/VISUAL_PIPELINE.md.
Each material gives <name>-color, <name>-normal and <name>-orm (occlusion, roughness, metalness) in KTX2.
"""

import json
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).parent
OUTPUT = HERE.parent.parent / 'apps/client/public/assets/materials'
# Relief and roughness: four times the pixels would weigh 5 MB each for no visible gain.
DETAIL_SIZE = 1024
AGENT = {'User-Agent': 'asset-build-script'}


def fetch(source: str, folder: Path) -> dict[str, Path]:
    """Files of one source: color, normal, and either orm or separate roughness, metalness, occlusion."""
    site, name, size = source.split(':')
    target = folder / name
    if site == 'ph':
        if not (target / 'arm.jpg').exists():
            target.mkdir(parents=True, exist_ok=True)
            request = urllib.request.Request(f'https://api.polyhaven.com/files/{name}', headers=AGENT)
            files = json.load(urllib.request.urlopen(request, timeout=60))
            for key in ('Diffuse', 'nor_gl', 'arm'):
                request = urllib.request.Request(files[key][size]['jpg']['url'], headers=AGENT)
                (target / f'{key}.jpg').write_bytes(urllib.request.urlopen(request, timeout=120).read())
        return {'color': target / 'Diffuse.jpg', 'normal': target / 'nor_gl.jpg', 'orm': target / 'arm.jpg'}
    prefix = f'{name}_{size}-JPG_'
    if not (target / f'{prefix}Color.jpg').exists():
        target.mkdir(parents=True, exist_ok=True)
        archive = target / 'source.zip'
        request = urllib.request.Request(f'https://ambientcg.com/get?file={name}_{size}-JPG.zip', headers=AGENT)
        archive.write_bytes(urllib.request.urlopen(request, timeout=300).read())
        with zipfile.ZipFile(archive) as content:
            # Only the pictures, whatever else the archive holds.
            for entry in content.namelist():
                if entry.startswith(prefix) and entry.endswith('.jpg') and '/' not in entry:
                    (target / entry).write_bytes(content.read(entry))
        archive.unlink()
    parts = {
        'color': 'Color', 'normal': 'NormalGL', 'roughness': 'Roughness',
        'metalness': 'Metalness', 'occlusion': 'AmbientOcclusion', 'opacity': 'Opacity',
    }
    paths = {key: target / f'{prefix}{part}.jpg' for key, part in parts.items()}
    return {key: path for key, path in paths.items() if path.exists()}


def load(path: Path, mode: str = 'RGB') -> np.ndarray:
    return np.asarray(Image.open(path).convert(mode), dtype=np.float64) / 255


to_linear = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
to_srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055)


def adjust(color: np.ndarray, spec: dict) -> np.ndarray:
    """Brings the average to a known brightness, so that every material answers alike to the baked light."""
    linear = to_linear(color)
    grey = linear @ [0.2126, 0.7152, 0.0722]
    linear = grey[..., None] + (linear - grey[..., None]) * spec.get('saturation', 1)
    if 'mean' in spec:
        linear *= to_linear(np.float64(spec['mean'] / 255)) / grey.mean()
    return to_srgb(np.clip(linear, 0, 1))


def clouds(size: int) -> np.ndarray:
    """Smooth values from 0 to 1 that repeat without a seam."""
    pick = np.random.default_rng(4)
    y, x = np.mgrid[0:size, 0:size] / size * 2 * np.pi
    waves = [(pick.integers(-4, 5), pick.integers(-4, 5), pick.random() * 6.28) for _ in range(14)]
    total = sum(np.cos(a * x + b * y + shift) for a, b, shift in waves)
    return (total - total.min()) / np.ptp(total)


def repaint(color: np.ndarray, style: str) -> np.ndarray:
    """Replaces the red paint of the source, keeping its scratches and chips."""
    paint = np.clip((color[..., 0] - color[..., 1] - 0.1) / 0.22, 0, 1)
    if style == 'neutral':
        # Chips gather in a few places instead of dotting everything.
        paint = np.maximum(paint, np.clip((clouds(paint.shape[0]) - 0.27) * 6, 0, 1))
    worn = np.clip(color[..., 1] * 1.6, 0, 1)[..., None]
    steel = np.array([0.46, 0.42, 0.39]) * (0.55 + 0.45 * worn)
    if style == 'neutral':
        # White: every use gives its own tint.
        fresh = np.full(3, 0.86) * (0.9 + 0.1 * worn)
    else:
        size = color.shape[0]
        y, x = np.mgrid[0:size, 0:size] / size
        stripe = np.abs(((x + y) * 2) % 1 - 0.5) * 2
        edge = np.clip((stripe - 0.5) * size / 6 + 0.5, 0, 1)[..., None]
        fresh = np.array([0.8, 0.56, 0.1]) * edge + np.array([0.09, 0.09, 0.09]) * (1 - edge)
    return steel * (1 - paint[..., None]) + fresh * paint[..., None]


def write(name: str, kind: str, pixels: np.ndarray) -> None:
    image = Image.fromarray(np.round(np.clip(pixels, 0, 1) * 255).astype(np.uint8))
    if kind != 'color' and image.width > DETAIL_SIZE:
        image = image.resize((DETAIL_SIZE, DETAIL_SIZE), Image.Resampling.LANCZOS)
    target = OUTPUT / f'{name}-{kind}.ktx2'
    channels = 'R8G8B8A8' if pixels.shape[2] == 4 else 'R8G8B8'
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / 'image.png'
        image.save(source)
        space = ['--format', f'{channels}_{"SRGB" if kind == "color" else "UNORM"}']
        space += ['--assign-tf', 'srgb' if kind == 'color' else 'linear']
        # Relief shows compression artifacts at once: it gets the better, larger format.
        packing = (
            ['--encode', 'uastc', '--uastc-quality', '2', '--uastc-rdo', '--uastc-rdo-l', '1.5', '--zstd', '20']
            if kind == 'normal'
            else ['--encode', 'basis-lz', '--clevel', '2', '--qlevel', '190']
        )
        subprocess.run(['ktx', 'create', *space, *packing, '--generate-mipmap', source, target], check=True)
    print(f'{target.name}: {image.width} px, {target.stat().st_size / 1024:.0f} KB', flush=True)


def build(name: str, spec: dict, folder: Path) -> None:
    sources = spec['source'] if isinstance(spec['source'], list) else [spec['source']]
    if spec.get('decal'):
        # One stain above the other, with the opacity in the alpha channel.
        halves = []
        for source in sources:
            files = fetch(source, folder)
            stain = np.dstack([load(files['color']), load(files['opacity'], 'L')])
            # Fades before the borders, where mipmaps would mix both halves.
            height, width = stain.shape[:2]
            x = np.minimum(np.arange(width), np.arange(width)[::-1]) / (width * 0.06)
            y = np.minimum(np.arange(height), np.arange(height)[::-1]) / (height * 0.03)
            stain[..., 3] *= np.clip(x, 0, 1) * np.clip(y, 0, 1)[:, None]
            halves.append(stain)
        write(name, 'color', np.vstack(halves))
        return
    files = fetch(sources[0], folder)
    if spec.get('glass'):
        dirt = load(files['opacity'], 'L')
        dirt = np.vstack([dirt, dirt[::-1]])
        write(name, 'color', np.dstack([np.full((*dirt.shape, 3), [0.2, 0.17, 0.13]), 0.1 + 0.75 * dirt]))
        return

    color = load(files['color'])
    normal = load(files['normal'])
    if 'orm' in files:
        orm = load(files['orm'])
    else:
        plain = lambda key, value: load(files[key], 'L') if key in files else np.full(color.shape[:2], value)
        orm = np.dstack([plain('occlusion', 1), plain('roughness', 0.6), plain('metalness', 0)])
    if 'paint' in spec:
        color = repaint(color, spec['paint'])
    if spec.get('holes'):
        # Never see-through: nobody must be seen, or shot at, through a floor.
        solid = load(files['opacity'], 'L')
        color = adjust(color, spec) * solid[..., None]
        orm = np.dstack([orm[..., 0] * (0.1 + 0.9 * solid), np.maximum(orm[..., 1], 1 - solid), orm[..., 2] * solid])
    else:
        color = adjust(color, spec)
    write(name, 'color', color)
    if spec.get('paint') == 'stripes':
        # Same scratches as the plain paint, whose other maps it shares.
        return
    write(name, 'normal', normal)
    write(name, 'orm', orm)


if __name__ == '__main__':
    OUTPUT.mkdir(parents=True, exist_ok=True)
    specs = json.loads((HERE / 'materials.json').read_text())
    for chosen in sys.argv[2:] or specs:
        build(chosen, specs[chosen], Path(sys.argv[1]))
