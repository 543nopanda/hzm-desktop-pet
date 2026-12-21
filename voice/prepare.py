"""Fetch only the pinned upstream inference code and data required by the v5 preset."""
from hashlib import file_digest
from pathlib import Path
from shutil import copyfileobj
from urllib.request import urlopen
from zipfile import ZipFile

LOCAL = Path(__file__).resolve().parents[1] / 'local'
GSV = LOCAL / 'GPT-SoVITS'
MODELS = GSV / 'GPT_SoVITS/pretrained_models'
REV = '04a44eb977586645f33594b72af13a035a2056c6'
HF = 'https://huggingface.co/lj1995/GPT-SoVITS/resolve/8f8857563c040d542de108a2c18b0425abd6c9c5/'
LANG = 'https://dl.fbaipublicfiles.com/fasttext/supervised-models/'
FILES = {
    'chinese-hubert-base/config.json': 'c3e5060a1277e0f078cc6be9da4528a605dba6ece93018981fe2c820e5c7b103',
    'chinese-hubert-base/preprocessor_config.json': 'dcd684124d06722947939d41ea6ae58dbf10968c60a11a29f23ddc602c64a29b',
    'chinese-hubert-base/pytorch_model.bin': '24164f129c66499d1346e2aa55f183250c223161ec2770c0da3d3b08cf432d3c',
    'chinese-roberta-wwm-ext-large/config.json': '3d57de2fd7e80d0e5c8ff194f0bbb6baa10df7e43fc262a0cc71298a78b0a3e5',
    'chinese-roberta-wwm-ext-large/pytorch_model.bin': 'e53a693acc59ace251d143d068096ae0d7b79e4b1b503fa84c9dcf576448c1d8',
    'chinese-roberta-wwm-ext-large/tokenizer.json': '173796956820ea27bd14f76bf28162607ff4254807e2948253eb5b46f5bb643b',
    'gsv-v5-pretrained/vocoder.pth': 'b7543c83222aa2105bb4efb56845086bc5f2eeba61243d723ffa062052b3221f',
    'fast_langdetect/lid.176.bin': '7e69ec5451bc261cc7844e49e4792a85d7f09c06789ec800fc4a44aec362764e',
    'fast_langdetect/lid.176.ftz': '8f3472cfe8738a7b6099e8e999c3cbfae0dcd15696aac7d7738a8039db603e83',
}


def fetch(url, path, digest):
    source = path
    if not path.is_file():
        print('下载', path.name, flush=True)
        path.parent.mkdir(parents=True, exist_ok=True)
        source = path.with_suffix(path.suffix + '.part')
        with urlopen(url, timeout=150) as r, source.open('wb') as out:
            copyfileobj(r, out)
    with source.open('rb') as f:
        if file_digest(f, 'sha256').hexdigest() != digest:
            raise SystemExit(f'校验失败，请移出 {source} 后重试')
    if source != path:
        source.replace(path)
    return path


def prepare():
    if not (GSV / 'GPT_SoVITS/TTS_infer_pack/TTS.py').is_file():
        code = fetch('https://codeload.github.com/RVC-Boss/GPT-SoVITS/zip/' + REV,
                     LOCAL / 'gsv-tag.zip', '21c421dc7734e276433787008f097b871041b1e11b2855b64df23492aeaf6467')
        with ZipFile(code) as z:
            z.extractall(LOCAL)
        (LOCAL / ('GPT-SoVITS-' + REV)).rename(GSV)
    for name, digest in FILES.items():
        url = LANG + Path(name).name if name.startswith('fast_langdetect/') else HF + name
        fetch(url, MODELS / name, digest)
    text = GSV / 'GPT_SoVITS/text'
    if not (text / 'G2PWModel/g2pW.onnx').is_file():
        g2pw = fetch('https://huggingface.co/XXXXRT/GPT-SoVITS-Pretrained/resolve/'
                     '0c47645e02a7bc3688d7b263b0042c81e3cd82cd/G2PWModel.zip',
                     LOCAL / 'G2PWModel.zip', '46292be0374a49308069233cd5c147ae4c41806558e4781a2467a31a4d8099da')
        with ZipFile(g2pw) as z:
            z.extractall(text)
    print('GPT-SoVITS base files OK')


if __name__ == '__main__':
    prepare()
