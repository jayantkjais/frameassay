"""Build a portable, self-contained ZIP from a verified local release build."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
STATIC = """compact.html compact.css quick-results.txt trace-results.txt field.json field.txt validation.txt validation.json index.html inspection.css style.css guide.css workspace.css mark.svg
plex-sans.woff2 plex-mono.woff2 plex-sans-OFL.txt plex-mono-OFL.txt preview.jpg examples/eagle-copy.jpg
examples/astronaut.png.thumb.jpg examples/eagle.png.thumb.jpg examples/fox.jpg.thumb.jpg
examples/leopard.mp4.thumb.jpg examples/study.png.thumb.jpg examples/reports.json
notices.txt trust.json C2PA-TRUST-LIST.pem C2PA-TSA-TRUST-LIST.pem
evaluation.txt evaluation.json trials.txt trials.json examples/fox.jpg examples/study.png
examples/leopard.mp4 examples/leopard.jpg examples/astronaut.png examples/eagle.png""".split()
GENERATED = """compact.js app.js inspect.js signed-worker.js models.lock.json runtime/c2pa.wasm
runtime/ort.wasm.min.mjs runtime/ort-wasm-simd-threaded.mjs
runtime/ort-wasm-simd-threaded.wasm""".split()
TOP = ['serve.py','LICENSE','docs/NOTICE.md','Open FrameAssay.cmd',
       'Open FrameAssay.command','START HERE.txt']


def file_hash(path):
    value = sha256()
    with path.open('rb') as source:
        for data in iter(lambda: source.read(1 << 20), b''):
            value.update(data)
    return value.hexdigest()


def check(path, expected):
    if file_hash(path) != expected:
        raise ValueError(f'Unexpected {path.name}. Rebuild before packaging.')


def members():
    dist = ROOT / 'dist'
    build = json.loads((dist / '.build-manifest.json').read_bytes())
    sources = {'package.json', 'package-lock.json', 'models.lock.json',
               'scripts/build.mjs','experiments/hybrid/photo.json','experiments/hybrid/video.json',
    'experiments/hybrid/infer.mjs','experiments/hybrid/video.mjs','experiments/hybrid/motion.mjs',
    'experiments/trace/features.mjs','experiments/trace/score.mjs','experiments/trace/compact.json','experiments/trace/combined.json', 'scripts/manifest.mjs'}
    for directory in ('src', 'public'):
        sources.update(p.relative_to(ROOT).as_posix() for p in (ROOT / directory).rglob('*')
                       if p.is_file() and not p.name.startswith('.'))
    outputs = {'dist/' + name for name in GENERATED if name != 'models.lock.json'}
    if sources != set(build['source']) or outputs != set(build['output']):
        raise ValueError('Build inputs or outputs changed. Run npm run build again.')
    for name, digest in {**build['source'], **build['output']}.items():
        check(ROOT / name, digest)
    if {'public/' + name for name in STATIC} != {s for s in sources if s.startswith('public/')}:
        raise ValueError('Public files and portable package contents disagree.')
    for name in STATIC:
        check(dist / name, file_hash(ROOT / 'public' / name))
    check(dist / 'models.lock.json', file_hash(ROOT / 'models.lock.json'))
    for record in json.loads((dist / 'trust.json').read_bytes())['lists']:
        check(dist / record['file'], record['sha256'])
    files = STATIC + GENERATED
    if len(files) != len(set(files)):
        raise ValueError('Duplicate application filename')
    for model in json.loads((dist / 'models.lock.json').read_bytes()):
        filename = 'weights/' + model['id'] + '.onnx'
        check(dist / filename, model['sha256'])
        files.append(filename)
    return sorted(TOP + ['dist/' + file for file in files])


def package(output):
    version = json.loads((ROOT / 'package.json').read_bytes())['version']
    output.mkdir(parents=True, exist_ok=True)
    dest = output / f'frameassay-{version}.zip'
    files = members()
    with NamedTemporaryFile(dir=output, suffix='.part', delete=False) as f:
        staging = Path(f.name)
    try:
        with ZipFile(staging,'w',compression=ZIP_DEFLATED) as archive:
            for name in files:
                path = ROOT / name
                if not path.is_file() or path.is_symlink() or ROOT not in path.resolve().parents:
                    raise ValueError(f'Missing or unsafe file {name}')
                data = path.read_bytes()
                if name.endswith('.cmd'):
                    data = data.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
                if name == 'docs/NOTICE.md':
                    data = data.replace(b'../public/', b'../dist/').replace(b'../models.lock.json', b'../dist/models.lock.json')
                info = ZipInfo('FrameAssay/' + name, date_time=(2026,1,1,0,0,0))
                info.create_system = 3
                info.external_attr = (0o100755 if name.endswith('.command') else 0o100644) << 16
                archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=2)
        with ZipFile(staging) as archive:
            if len(archive.namelist()) != len(files) or archive.testzip():
                raise ValueError('ZIP verification failed')
        staging.replace(dest)
        checksum = file_hash(dest) + '  ' + dest.name + '\n'
        dest.with_suffix('.zip.sha256').write_bytes(checksum.encode('ascii'))
        print(checksum.strip())
    finally:
        staging.unlink(missing_ok=True)


if __name__ == '__main__':
    options = ArgumentParser(description=__doc__)
    options.add_argument('output',type=Path,help='Destination folder')
    package(options.parse_args().output)
