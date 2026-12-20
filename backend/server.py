import io
import numpy as np
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image

app = FastAPI(title="Atelier Face ID Backend (InsightFace + Depth Anything V2)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_face_app = None
_depth_pipe = None


def get_models():
    global _face_app, _depth_pipe
    if _face_app is None:
        from insightface.app import FaceAnalysis

        _face_app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
        _face_app.prepare(ctx_id=0, det_size=(640, 640))
    if _depth_pipe is None:
        from transformers import pipeline

        _depth_pipe = pipeline(
            task="depth-estimation",
            model="depth-anything/Depth-Anything-V2-Small-hf",
        )
    return _face_app, _depth_pipe


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/analyze")
async def analyze_face(file: UploadFile = File(...)):
    raw = await file.read()
    pil_img = Image.open(io.BytesIO(raw)).convert("RGB")
    rgb = np.array(pil_img)

    face_app, depth_pipe = get_models()
    faces = face_app.get(rgb[:, :, ::-1])
    if not faces:
        return {"detected": False, "embedding_dim": 0, "depth_points": 0}

    primary = faces[0]
    embedding = primary.normed_embedding.tolist()

    # Crop face box and run Depth Anything V2 for 30,000+ dense 3D points
    x1, y1, x2, y2 = [max(0, int(v)) for v in primary.bbox]
    crop = pil_img.crop((x1, y1, x2, y2)).resize((180, 180))
    depth_out = depth_pipe(crop)["depth"]
    depth_arr = np.array(depth_out, dtype=np.float32)

    return {
        "detected": True,
        "embedding_dim": len(embedding),
        "embedding_preview": embedding[:12],
        "depth_points": int(depth_arr.size),
        "depth_min": float(depth_arr.min()),
        "depth_max": float(depth_arr.max()),
        "det_score": float(primary.det_score),
    }
