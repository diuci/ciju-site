// 小朋友写话 29 个场景（C1）：复用现有 6,337 条词句，不改原文、不造新句。
// 每个场景挂到已有的 ciju 场景 id 上，再用关键词兜底；命中成人场景组（心动/生死/失意）的句子一律排除。
// 另：内容仓「诗文摘句」批次（note 以「主题：」开头，420 条）为文言文长段摘录，场景标签不可靠，
// 一律不进小朋友视图（成人场景页仍可见，不影响全站口径 6,337 条）。
// 供首页/场景页「小朋友写话」入口、构建期 gid 归集与主站 tools/check-age.mjs 共用。

export const ADULT_GROUPS = ['qingai', 'shengsi', 'shiyi']

export const KID_SCENES = [
  // 写景 10
  { id: 'kid-spring', name: '写春天', group: '写景', scenes: ['chuchun', 'lichun', 'taqing', 'yushui', 'jingzhe'], kw: ['春', '柳', '桃', '杏', '莺', '东风', '草长'] },
  { id: 'kid-summer', name: '写夏天', group: '写景', scenes: ['chengxia', 'xiazhi', 'naliang', 'youyong'], kw: ['夏', '蝉', '荷', '莲', '蛙', '蜻蜓', '纳凉', '暑'] },
  { id: 'kid-autumn', name: '写秋天', group: '写景', scenes: ['liqiu', 'qiufen', 'shuangjiang'], kw: ['秋', '落叶', '枫', '霜', '菊', '雁', '桂'] },
  { id: 'kid-winter', name: '写冬天', group: '写景', scenes: ['handong', 'lidong', 'hanjia', 'dongzhi'], kw: ['冬', '炉', '北风', '霜雪', '岁寒', '寒冬', '严寒', '寒风', '寒夜', '寒雪', '寒梅', '冷'] },
  { id: 'kid-snow', name: '写雪', group: '写景', scenes: ['chuxue', 'daxue', 'xiaoxue', 'tingxue', 'mianhua'], kw: ['雪', '飞雪', '白雪', '冰', '霜', '梨花'] },
  { id: 'kid-rain', name: '写雨', group: '写景', scenes: ['yutian', 'duyun', 'yushui', 'jiangnan'], kw: ['雨', '伞', '芭蕉', '檐'] },
  { id: 'kid-sun', name: '写太阳', group: '写景', scenes: ['taiyan'], kw: ['太阳', '阳光', '日头', '暖阳', '春暖', '暖风', '向阳', '晴', '日出', '朝阳', '夕阳', '晖', '照我'] },
  { id: 'kid-moon', name: '写月亮', group: '写景', scenes: ['zhongqiu', 'yexing'], kw: ['明月', '月明', '月色', '月光', '月华', '月出', '新月', '弯月', '圆月', '婵娟', '望月', '对月', '月下', '月照', '月落', '月儿', '中秋'] },
  { id: 'kid-stars', name: '写星星', group: '写景', scenes: ['liuxing', 'luying', 'yexing'], kw: ['星', '银河', '流萤', '萤火', '夜空'] },
  { id: 'kid-mountain', name: '写山水', group: '写景', scenes: ['dengshan', 'dengding', 'kuangye', 'jiangnan', 'taqing'], kw: ['青山', '山水', '高山', '山高', '空山', '山花', '山中', '山光', '山峰', '峰', '岭', '溪', '泉', '瀑布', '飞流', '湖光', '大海', '海上', '海日', '海月', '海边', '潮', '浪', '波', '涛', '水光', '水色', '清流', '长河', '黄河', '长江', '大江', '烟波', '碧水', '绿水'] },
  // 写物 5
  { id: 'kid-flower', name: '写花草', group: '写物', scenes: ['chunhua', 'shanghua', 'huayuan', 'yanghua'], kw: ['花', '草', '叶', '蕊', '芳菲'] },
  { id: 'kid-tree', name: '写大树', group: '写物', scenes: ['taqing', 'luying', 'kuangye'], kw: ['树', '林', '柳', '松', '竹', '荫', '枝', '桐', '槐', '桑'] },
  { id: 'kid-bird', name: '写小鸟', group: '写物', scenes: [], kw: ['鸟', '燕', '莺', '雁', '鹤', '雀', '鸦', '鹭', '鸥', '鹃', '鹂', '蝶'] },
  { id: 'kid-pet', name: '写小动物', group: '写物', scenes: ['maogou', 'yangchong'], kw: ['猫', '狗', '犬', '狸奴', '鱼', '虫', '蝶', '鹅', '鸭', '牛', '羊', '蚕', '鸡', '豚', '鹿', '猿', '鹤'] },
  { id: 'kid-food', name: '写美食', group: '写物', scenes: ['chihe', 'jujia', 'xiaochu', 'nianfan'], kw: ['饭', '菜', '茶', '果', '稻', '笋', '鱼', '肉', '炊', '羹', '饼', '桃', '瓜', '豆', '粥', '汤', '糖', '粽', '橘', '梨', '枣', '栗', '饴', '饺', '米', '麦', '藕', '蟹', '虾', '豚', '羊', '酪', '酥', '糕', '豆腐', '青团', '月饼', '糖葫芦'] },
  // 写人 4
  { id: 'kid-family', name: '写爸爸妈妈和家人', chip: '写家人', group: '写人', scenes: ['jujia', 'nianfan', 'sixiang'], kw: ['妈妈', '爸爸', '母亲', '父亲', '奶奶', '爷爷', '家人', '回家', '家书', '故乡', '故园', '姐妹', '儿女', '稚子', '童孙', '爷娘', '爹娘', '阿母', '阿爷', '慈母', '游子', '思乡', '乡书'] },
  { id: 'kid-teacher', name: '写老师', group: '写人', scenes: [], kw: ['老师', '先生', '师恩', '讲台', '课堂', '粉笔', '黑板', '教书', '师者', '为师', '杏坛', '程门', '立雪', '青出于蓝', '弟子', '受业', '传道', '授业', '解惑', '吾师'] },
  { id: 'kid-friend', name: '写朋友同学', chip: '写朋友', group: '写人', scenes: ['tongchuang'], kw: ['朋友', '同学', '伙伴', '少年', '故人', '知交', '同窗', '同砚', '高朋', '友', '侣'] },
  { id: 'kid-self', name: '写我自己', group: '写人', scenes: ['tongnian', 'qiuqian'], kw: ['我', '童年', '小时候', '长大', '少年', '吾', '予'] },
  // 写事 4
  { id: 'kid-festival', name: '写过节日', group: '写事', scenes: ['nianfan', 'zhongqiu', 'yanhuo', 'laba', 'dongzhi'], kw: ['过节', '节日', '佳节', '时节', '过年', '团圆', '烟花', '灯笼', '除夕', '元日', '正月', '重阳', '端午', '七夕', '中秋', '腊月', '爆竹', '新桃', '屠苏', '守岁', '元宵', '花灯', '龙舟', '粽'] },
  { id: 'kid-school', name: '写校园生活', chip: '写校园', group: '写事', scenes: ['tongnian', 'qiuqian'], kw: ['校园', '上学', '课堂', '读书', '下课', '同学', '学校', '书声', '灯火', '三更', '勤学', '点灯', '考棚', '童子', '儿童散学', '学童', '书屋', '书院', '墨', '笔'] },
  { id: 'kid-travel', name: '写旅行出游', chip: '写旅行', group: '写事', scenes: ['taqing', 'luying', 'dengshan'], kw: ['旅行', '春游', '出游', '路上', '风景', '扁舟', '轻舟', '孤帆', '行舟', '客船', '渡口', '驿路', '山行', '远行', '远游', '漫游', '天涯'] },
  { id: 'kid-hometown', name: '写家乡', group: '写事', scenes: ['sixiang'], kw: ['家乡', '故乡', '老家', '村', '巷', '乡', '故人', '故园', '桑梓', '乡音'] },
  // 心情 6
  { id: 'kid-happy', name: '写开心', group: '心情', scenes: ['yanhuo', 'qiuqian', 'tongnian'], kw: ['喜', '乐', '笑', '欢', '开心'] },
  { id: 'kid-sad', name: '写难过', group: '心情', scenes: [], kw: ['泪', '悲', '难过', '伤心', '哭', '愁', '哀'] },
  { id: 'kid-angry', name: '写生气', group: '心情', scenes: [], kw: ['怒', '生气', '气冲冲', '嗔', '愤', '愠', '怒发'] },
  { id: 'kid-afraid', name: '写害怕', group: '心情', scenes: [], kw: ['怕', '惊', '恐', '吓', '惧', '惊弓', '胆战', '心惊', '战战', '兢兢', '惴惴', '发怵', '毛骨', '不敢'] },
  { id: 'kid-nervous', name: '写紧张', group: '心情', moods: ['jinzhang', 'tante', 'jiaolv'], scenes: [], kw: ['紧张', '心跳', '忐忑', '屏息', '心慌', '慌张', '拘谨', '手心', '不敢喘', '战战', '兢兢', '惊弓之鸟', '提心吊胆'] },
  { id: 'kid-brave', name: '写勇敢', group: '心情', scenes: ['dengding', 'kuangye'], kw: ['勇', '敢', '不怕', '无畏', '向前', '壮士', '英雄', '豪气', '凌云', '壮'] },
]

// 兼容两种词句结构：内容仓 JSON（scenes / moods / text / note / source）与构建期 D.pieces（s / m / t / n）
function scenesOf(piece) { return piece.scenes || piece.s || [] }
function moodsOf(piece) { return piece.moods || piece.m || [] }
function textOf(piece) { return piece.text || piece.t || '' }
function noteOf(piece) { return piece.note || piece.n || '' }

/** 内容仓「诗文摘句」批次（文言文长段摘录 + 不可靠标签）：不进小朋友视图。 */
export function isThemeExcerpt(piece) {
  return noteOf(piece).startsWith('主题：') || (piece.source && piece.source.sheet === '诗文摘句')
}
/** 是否落入成人场景组（心动与情爱 / 生死与无常 / 失意与低谷）——落入者不进小朋友视图。 */
export function inAdultGroup(piece, sceneGroupById) {
  return scenesOf(piece).some(id => ADULT_GROUPS.includes(sceneGroupById[id]))
}
/** 单条词句是否属于某个小朋友场景（供构建期按 gid 归场景；不设「最多 3 个」上限）。 */
export function matchesKidScene(piece, k, sceneGroupById) {
  if (isThemeExcerpt(piece)) return false
  if (inAdultGroup(piece, sceneGroupById)) return false
  const scenes = scenesOf(piece)
  const moods = moodsOf(piece)
  const text = textOf(piece)
  const byScene = scenes.some(id => k.scenes.includes(id))
  const byMood = (k.moods || []).some(m => moods.includes(m))
  const byKw = k.kw.some(w => text.includes(w))
  return byScene || byMood || byKw
}
/** 排序权重：正文命中关键词(3) > 场景/心情命中(2) > 其余；同分按字数短到长。 */
export function kidSceneScore(piece, k, sceneGroupById) {
  if (!matchesKidScene(piece, k, sceneGroupById)) return 0
  if (k.kw.some(w => textOf(piece).includes(w))) return 3
  return 2
}
/** 给一条词句判定命中哪些小朋友场景（最多 3 个）；成人场景组里的句子不进小朋友视图。 */
export function matchKidScenes(piece, sceneGroupById) {
  if (isThemeExcerpt(piece) || inAdultGroup(piece, sceneGroupById)) return []
  const hit = []
  for (const k of KID_SCENES) {
    if (matchesKidScene(piece, k, sceneGroupById)) hit.push(k.id)
    if (hit.length >= 3) break
  }
  return hit
}