"""Bounded recall over one authenticated room profile. No extra model call."""
from datetime import date
import json
import re

ACTIVITIES = {
    "window": "窗边看风景", "desk": "写代码", "sofa": "沙发听歌", "bookshelf": "翻相册",
    "door": "拆包裹", "fridge": "吃橘子", "bed": "睡觉", "note": "看便签",
    "water": "喝水", "stretch": "伸懒腰", "yawn": "打哈欠", "think": "想事情",
    "strawberry": "吃草莓", "watermelon": "吃西瓜", "grapes": "吃葡萄",
}
TOPICS = [
    ("窗边", "下雨", "雨天", "雨声", "听雨", "窗外", "看雨"),
    ("代码", "编程", "程序", "开发", "bug", "书桌"),
    ("建模", "blender", "模型", "3d"),
    ("相册", "照片", "摄影", "书架"),
    ("音乐", "听歌", "耳机", "沙发"),
    ("水果", "草莓", "橘子", "葡萄", "西瓜", "冰箱"),
    ("包裹", "快递", "补给", "取件"),
    ("昵称", "叫我", "称呼", "名字", "我叫什么"),
]


def match(query, text):
    query, text = query.lower(), text.lower()
    tokens = set(re.findall(r"[a-z0-9]+", text))
    tokens.update(re.findall(r"(?=([一-龥]{2}))", text))
    tokens -= {"喜欢", "我喜", "我不", "不喜", "最近", "我最", "正在", "在学", "我在"}
    exact = sum(token in query for token in tokens if len(token) >= 2)
    related = any(any(x in query for x in group) and any(x in text for x in group) for group in TOPICS)
    return min(12, exact * 4) + 3 * related


def recall(profile, request):
    if not profile or not profile.enabled or not request.use_memory:
        return {}
    scene = request.context
    query = request.message
    place = ACTIVITIES.get(scene.location, "")
    if scene.weather == "rain":
        place += " 雨天"
    if re.search("那个|上面|刚才|继续|后来|它呢", query):
        query += " " + " ".join(t.content for t in request.history[-4:] if t.role == "user")
    general = bool(re.search("记得|记忆|上次|以前|之前|做过|回忆|还记|一起做", query))
    broad = general and not any(term in query.lower() for group in TOPICS for term in group)
    notes = []
    for i, note in enumerate(json.loads(profile.notes)):
        score = match(query, note) * 4 + match(place, note)
        if re.search("我.*喜欢|我的爱好", query) and "喜欢" in note:
            score += 5
        if re.search("叫我|称呼", note):
            score += 1
        if score or broad:
            notes.append((score, i, note))
    episodes = json.loads(profile.snapshot).get("episodes", [])
    results = []
    for i, item in enumerate(episodes[:30] if isinstance(episodes, list) else []):
        if not isinstance(item, dict) or not isinstance(item.get("goal"), str):
            continue
        goal = item["goal"]
        if goal not in ACTIVITIES:
            continue
        try:
            day = date.fromisoformat(item["day"])
        except (ValueError, TypeError, KeyError):
            continue
        label = ACTIVITIES[goal]
        if item.get("rain") is True:
            label += "（雨天）"
        score = match(query, label) * 4 + (3 if goal == scene.location else 0)
        if score or broad:
            results.append((score, -i, day.isoformat(), label))
    chosen = []
    for _, _, day, label in sorted(results, reverse=True):
        if not any(x["活动"] == label for x in chosen):
            chosen.append({"日期": day, "活动": label})
        if len(chosen) == 2:
            break
    return {"玩家确认的记忆": [n for _, _, n in sorted(notes, reverse=True)[:3]],
            "玩家曾安排祁完成的活动": chosen}
