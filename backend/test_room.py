"""Run with DATABASE_URL=sqlite+aiosqlite:// and aiosqlite installed."""
import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch, MagicMock, AsyncMock

from fastapi import HTTPException
from room_memory import recall
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlmodel import SQLModel

from routers.room import SaveRequest, save_profile, profile, parse_reply, talk, Talk, DiaryRequest, write_diary


class TestRoom(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_async_engine("sqlite+aiosqlite://")
        async with self.engine.begin() as conn:
            await conn.run_sync(SQLModel.metadata.create_all)
        self.session = AsyncSession(self.engine)

    async def asyncTearDown(self):
        await self.session.close()
        await self.engine.dispose()

    async def test_private_notes_and_conflicts(self):
        a, b = SimpleNamespace(id=1), SimpleNamespace(id=2)
        async def write(user, version, **kwargs):
            return await save_profile(SaveRequest(version=version, **kwargs), user, self.session)
        await write(a, 0, notes=["喜欢雨天"], enabled=True, snapshot={"hat": 1})
        self.assertFalse((await profile(b, self.session))["enabled"])
        await write(b, 0, notes=["喜欢晴天"])
        await write(a, 1, snapshot={"hat": 3})
        with self.assertRaises(HTTPException) as err:
            await write(a, 1, notes=["旧存档"])
        self.assertEqual(err.exception.status_code, 409)
        self.assertEqual((await profile(a, self.session))["notes"], ["喜欢雨天"])
        await write(a, 2, notes=[], enabled=False)
        self.assertEqual((await profile(a, self.session))["notes"], [])
        self.assertEqual((await profile(b, self.session))["notes"], ["喜欢晴天"])
        self.assertEqual((await profile(b, self.session))["snapshot"], {})

    async def test_only_enabled_owner_notes_in_prompt(self):
        visitor = SimpleNamespace(id=101)
        await save_profile(SaveRequest(version=0, notes=["Blender", "我喜欢草莓"], enabled=True, snapshot={"episodes": [{"goal":"desk","day":"2026-12-25"}]}), visitor, self.session)
        request = Talk(message="还在建模吗", history=[], context=dict(
            location="desk", action="写代码", emotion="开心", oranges=2, events=[], night=True))
        async def prompt(user):
            async def lines():
                yield 'data: {"choices":[{"delta":{"content":"desk\\nOK"}}]}'
                yield 'data: [DONE]'
            with patch.dict("os.environ", DEEPSEEK_API_KEY="dummy"), patch("routers.room.httpx.AsyncClient") as cls:
                client = MagicMock()
                cls.return_value.__aenter__.return_value = client
                response = MagicMock()
                response.aiter_lines.return_value = lines()
                client.stream.return_value.__aenter__.return_value = response
                result = await talk(request, user, self.session)
                chunks = [json.loads(x) async for x in result.body_iterator]
                self.assertEqual(chunks, [{"action": "desk"}, {"text": "OK"}])
                return client.stream.call_args.kwargs["json"]["messages"][1]["content"]
        context = await prompt(visitor)
        self.assertIn("Blender", context)
        self.assertNotIn("草莓", context)
        self.assertIn("2026-12-25", context)
        self.assertNotIn("2026-12-25", await prompt(SimpleNamespace(id=102)))
        request.use_memory = False
        self.assertNotIn("2026-12-25", await prompt(visitor))
        request.use_memory = True
        self.assertNotIn("Blender", await prompt(SimpleNamespace(id=102)))
        await save_profile(SaveRequest(version=1, enabled=False), visitor, self.session)
        self.assertNotIn("Blender", await prompt(visitor))

    async def test_stream_whitelist(self):
        async def stream(parts):
            for part in parts:
                yield "data: " + json.dumps({"choices": [{"delta": {"content": part}}]})
            yield "data: [DONE]"
        async def frames(parts):
            return [json.loads(x) async for x in parse_reply(stream(parts))]
        self.assertEqual(await frames(["be", "d\n去", "睡啦"]), [
            {"action": "bed"}, {"text": "去"}, {"text": "睡啦"}])
        self.assertEqual(await frames(["delete\n你好"]), [{"action": None}, {"text": "你好"}])
        self.assertEqual(await frames(["你好"]), [{"text": "你好"}])

        self.assertEqual(await frames(["fri", "dge,bed\n好"]), [{"plan": ["fridge", "bed"]}, {"text": "好"}])
        self.assertEqual(await frames(["stop\n好"]), [{"stop": True}, {"text": "好"}])
        self.assertEqual((await frames(["stretch,wa", "ter,note\n好"]))[0],
                         {"plan": ["stretch", "water", "note"]})
        self.assertEqual((await frames(["think,yawn\n好"]))[0], {"plan": ["think", "yawn"]})
        self.assertEqual((await frames(["strawberry,grapes,watermelon\n好"]))[0],
                         {"plan": ["strawberry", "grapes", "watermelon"]})
        for bad in ("desk,desk", "desk,unknown", "door,bed,desk,sofa"):
            self.assertEqual((await frames([bad + "\n好"]))[0], {"action": None})

    async def test_diary_accepts_only_game_events(self):
        user = SimpleNamespace(id=201)
        with self.assertRaises(HTTPException) as error:
            await write_diary(DiaryRequest(lines=["私人的聊天"]), user)
        self.assertEqual(error.exception.status_code, 422)
        with patch.dict("os.environ", DEEPSEEK_API_KEY="dummy"), patch("routers.room.httpx.AsyncClient") as cls:
            response = MagicMock()
            response.json.return_value = {"choices": [{"message": {"content": "今天在窗边听了雨。"}}]}
            client = cls.return_value.__aenter__.return_value
            client.post = AsyncMock(return_value=response)
            result = await write_diary(DiaryRequest(lines=["听雨"]), user)
            self.assertEqual(result["prose"], "今天在窗边听了雨。")
            self.assertEqual(client.post.call_args.kwargs["json"]["messages"][1]["content"], "听雨")

    def test_recall_is_bounded_and_prioritizes_the_topic(self):
        notes = ["我喜欢草莓", "我喜欢摄影", "我正在学 Blender", "我喜欢编程", "叫我小林"]
        row = SimpleNamespace(enabled=True, notes=json.dumps(notes), snapshot=json.dumps({
            "episodes": [{"day": "2026-12-30", "goal": g} for g in ("window", "desk", "sofa", "bed")]
        }))
        request = Talk(message="还记得我之前的建模吗", history=[], context=dict(
            location="desk", action="写代码", emotion="开心", oranges=2, events=[], night=True))
        result = recall(row, request)
        self.assertEqual(result["玩家确认的记忆"][0], "我正在学 Blender")
        self.assertNotIn("我喜欢草莓", result["玩家确认的记忆"])
        request.message = "之前一起做过什么"
        result = recall(row, request)
        self.assertLessEqual(len(result["玩家确认的记忆"]), 3)
        self.assertEqual(len(result["玩家曾安排祁完成的活动"]), 2)
        row.enabled = False
        self.assertEqual(recall(row, request), {})
