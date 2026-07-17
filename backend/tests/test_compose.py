from __future__ import annotations
from fastapi.testclient import TestClient
from app.main import app

PROJECT = "cadastre_1938"
TEST_NAME ="test_compose"
TEST_FILENAME = f"{TEST_NAME}.jpg"

PAYLOAD = {
    "output_basename": TEST_NAME,
    "format": "JPEG", #"PNG-RGBA",
    "crop": {
        "x": 3908.323139912197,
        "y": 686.8689735014929,
        "width": 2439.6403128792244,
        "height": 2070.719094834073
    },
    "width": 1000,
    "planches": [
        {"name": f"FRAM059017_1Fi12_{i:02d}_m.png", "opacity": 1}
        for i in [
            2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
            21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36,
            37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52,
            53, 54, 55,
        ]
    ],
    "ref_image_opt": False,
    "mask_opt": False,
    "color_norm_opt": False,
}

client = TestClient(app)

def test_post_compose():
    response = client.delete(f"/api/compose/{PROJECT}/{TEST_FILENAME}")
    assert response.status_code == 200
    response = client.delete(f"/api/compose/{PROJECT}/{TEST_FILENAME}")
    assert response.status_code == 200
    print(f"/api/compose/{PROJECT}/{TEST_FILENAME}/meta")
    response = client.get(f"/api/compose/{PROJECT}/{TEST_FILENAME}/meta")
    assert response.status_code == 404

    response = client.get(f"/api/compose/{PROJECT}")
    assert response.status_code == 200
    initial = response.json()["outputs"]

    print("\n -- normal --")
    response = client.post(f"/api/compose/{PROJECT}", json=PAYLOAD)
    assert response.status_code == 200

    print("\n -- cache --")
    response = client.post(f"/api/compose/{PROJECT}", json=PAYLOAD)
    assert response.status_code == 200

    data = response.json()
    assert data["output"] == PAYLOAD["output_basename"]

    crop = PAYLOAD["crop"]
    scale = PAYLOAD["width"] / crop["width"]
    assert data["width"] == round(crop["width"] * scale)
    assert data["height"] == round(crop["height"] * scale)
    assert data["composed"], "expected at least one planche to land inside the crop"

    response = client.get(f"/api/compose/{PROJECT}")
    data = response.json()
    assert len(initial) + 1  == len(response.json()["outputs"])
    assert(data['outputs'][0]==f"{TEST_FILENAME}")

    response = client.get(f"/api/compose/{PROJECT}/{TEST_FILENAME}")
    assert response.status_code == 200

    response = client.get(f"/api/compose/{PROJECT}/{TEST_FILENAME}/meta")
    assert response.status_code == 200
    data = response.json()

    print(data)
