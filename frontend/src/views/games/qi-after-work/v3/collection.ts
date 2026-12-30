export const collectibleItems = [
  ['watermelon', '西瓜切片'], ['strawberry', '草莓'], ['grapes', '紫葡萄'], ['orange', '橙子'], ['star-fruit', '星星水果'],
  ['headphones', '耳机'], ['keyboard', '机械键盘'], ['notepad', '便签本'], ['sleep-pillow', '睡眠枕'], ['backpack', '背包'],
  ['parcel', '神秘包裹'], ['photo', '旧照片'], ['trophy', '小奖杯'], ['mystery-box', '未知盒子'],
] as const

export const achievementItems = [
  { id: 'first-action', title: '第一次互动', detail: '完成一次房间互动', icon: 'trophy' },
  { id: 'first-memory', title: '留下记忆', detail: '在今日记忆中留下记录', icon: 'photo' },
  { id: 'five-collectibles', title: '小小收藏家', detail: '收集 5 件房间物品', icon: 'mystery-box' },
  { id: 'all-collectibles', title: '房间寻宝家', detail: '收集全部房间物品', icon: 'trophy' },
]
