"""Sample wishes for filming, stored ONLY on this computer (tools/.wish-data/wishes.json, used by the
local test server). The live site and its database are not touched.

Run from the repository root:  python tools/seed_film_wishes.py
Then restart the local server and open /play/christmas-zone/film.html (it uses ?backend=local).
"""
import json
import secrets
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "tools" / ".wish-data" / "wishes.json"

SAMPLES = [
    ("가족 모두 아프지 않고 건강하게 해주세요", "민지", "KR", "ko"),
    ("올해는 꼭 합격할 수 있기를!", "", "KR", "ko"),
    ("할머니 댁에서 다 같이 크리스마스 보내고 싶어요", "도윤", "KR", "ko"),
    ("내년에도 우리 강아지랑 행복하게", "", "KR", "ko"),
    ("I hope my mom gets better soon", "Emma", "US", "en"),
    ("Snow on Christmas morning, please!", "", "GB", "en"),
    ("家族みんなが笑顔で過ごせますように", "ゆい", "JP", "ja"),
    ("来年は留学できますように", "", "JP", "ja"),
    ("希望新的一年万事如意", "小林", "CN", "zh"),
    ("Que mi familia esté siempre unida", "Lucía", "ES", "es"),
    ("Paix et douceur pour tout le monde", "", "FR", "fr"),
    ("Frohe Weihnachten an alle da draußen!", "Jonas", "DE", "de"),
    ("Que 2027 traga muita saúde para todos", "Ana", "BR", "pt"),
    ("세계 모든 아이들이 따뜻한 겨울을 보내길", "", "KR", "ko"),
    ("엄마 아빠 오래오래 건강하세요", "서연", "KR", "ko"),
    ("올해 고생한 나에게 따뜻한 휴식을", "", "KR", "ko"),
    ("내년엔 좋아하는 일로 먹고살기!", "준호", "KR", "ko"),
    ("우리 고양이 보리가 오래 곁에 있어 주길", "", "KR", "ko"),
    ("첫 월급 받으면 부모님 여행 보내드리고 싶어요", "하린", "KR", "ko"),
    ("수능 대박 나게 해주세요 🙏", "", "KR", "ko"),
    ("멀리 있는 친구와 꼭 다시 만나길", "지우", "KR", "ko"),
    ("우리 가족 모두 웃는 일만 가득하길", "", "KR", "ko"),
    ("이번 겨울엔 첫눈 오는 날 고백 성공!", "", "KR", "ko"),
    ("아픈 사람 없는 따뜻한 연말 되기를", "은우", "KR", "ko"),
    ("おばあちゃんが元気でいてくれますように", "さくら", "JP", "ja"),
    ("今年のクリスマスは雪が降りますように", "", "JP", "ja"),
    ("大切な人とずっと一緒にいられますように", "はると", "JP", "ja"),
    ("来年こそ夢がかないますように", "", "JP", "ja"),
    ("世界中のみんなが幸せでありますように", "あおい", "JP", "ja"),
]


def main():
    now = int(time.time() * 1000)
    wishes = []
    for i, (text, name, region, lang) in enumerate(SAMPLES):
        wishes.append({
            "id": "film-" + secrets.token_urlsafe(6),
            "text": text, "name": name,
            "art": i % 8, "paper": (i * 5) % 6, "seal": (i * 3) % 6,
            "region": region, "lang": lang,
            "created": now - (len(SAMPLES) - i) * 600000,
            "reports": {}, "hidden": False,
        })
    DATA.parent.mkdir(parents=True, exist_ok=True)
    DATA.write_text(json.dumps(wishes, ensure_ascii=False), encoding="utf-8")
    print("wrote", len(wishes), "sample wishes to", DATA)


if __name__ == "__main__":
    main()
