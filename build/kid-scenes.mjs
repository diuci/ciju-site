// 小朋友写话 29 个场景（C1）：复用现有 6,337 条词句，不改原文、不造新句。
// 每个场景挂到已有的 ciju 场景 id 上，再用关键词兜底；命中成人场景组（心动/生死/失意）的句子一律排除。
// 供首页「小朋友写话」入口与主站 tools/check-age.mjs 共用。

export const ADULT_GROUPS = ['qingai', 'shengsi', 'shiyi']

export const KID_SCENES = [
  // 写景 10
  { id: 'kid-spring', name: '写春天', group: '写景', scenes: ['chuchun', 'lichun', 'taqing', 'yushui', 'jingzhe'], kw: ['春', '柳', '燕'] },
  { id: 'kid-summer', name: '写夏天', group: '写景', scenes: ['chengxia', 'xiazhi', 'naliang', 'youyong'], kw: ['夏', '蝉', '荷'] },
  { id: 'kid-autumn', name: '写秋天', group: '写景', scenes: ['liqiu', 'qiufen', 'shuangjiang'], kw: ['秋', '落叶', '枫'] },
  { id: 'kid-winter', name: '写冬天', group: '写景', scenes: ['handong', 'lidong', 'hanjia', 'dongzhi'], kw: ['冬', '寒', '炉'] },
  { id: 'kid-snow', name: '写雪', group: '写景', scenes: ['chuxue', 'daxue', 'xiaoxue', 'tingxue', 'mianhua'], kw: ['雪', '白'] },
  { id: 'kid-rain', name: '写雨', group: '写景', scenes: ['yutian', 'duyun', 'yushui', 'jiangnan', 'qingming'], kw: ['雨', '伞'] },
  { id: 'kid-sun', name: '写太阳', group: '写景', scenes: ['taiyan'], kw: ['太阳', '阳光', '日头', '暖'] },
  { id: 'kid-moon', name: '写月亮', group: '写景', scenes: ['zhongqiu', 'yexing'], kw: ['月', '婵娟'] },
  { id: 'kid-stars', name: '写星星', group: '写景', scenes: ['liuxing', 'luying', 'yexing'], kw: ['星', '银河'] },
  { id: 'kid-mountain', name: '写山水', group: '写景', scenes: ['dengshan', 'dengding', 'kuangye', 'jiangnan', 'taqing'], kw: ['山', '水', '江', '湖', '海'] },
  // 写物 5
  { id: 'kid-flower', name: '写花草', group: '写物', scenes: ['chunhua', 'shanghua', 'huayuan', 'yanghua'], kw: ['花', '草', '叶'] },
  { id: 'kid-tree', name: '写大树', group: '写物', scenes: ['taqing', 'luying', 'kuangye'], kw: ['树', '林', '柳', '松', '竹', '荫'] },
  { id: 'kid-bird', name: '写小鸟', group: '写物', scenes: [], kw: ['鸟', '燕', '莺', '雁', '鹤', '雀', '鸦'] },
  { id: 'kid-pet', name: '写小动物', group: '写物', scenes: ['maogou', 'yangchong'], kw: ['猫', '狗', '鱼', '虫', '蝶', '兔'] },
  { id: 'kid-food', name: '写美食', group: '写物', scenes: ['chihe', 'jujia', 'xiaochu', 'nianfan'], kw: ['饭', '菜', '茶', '果', '香'] },
  // 写人 4
  { id: 'kid-family', name: '写爸爸妈妈和家人', group: '写人', scenes: ['jujia', 'nianfan', 'sixiang'], kw: ['妈妈', '爸爸', '母亲', '父亲', '奶奶', '爷爷', '家人', '回家'] },
  { id: 'kid-teacher', name: '写老师', group: '写人', scenes: [], kw: ['老师', '先生', '师恩', '讲台', '课堂', '粉笔', '黑板', '教书'] },
  { id: 'kid-friend', name: '写朋友同学', group: '写人', scenes: ['pengyoujucan', 'tongchuang'], kw: ['朋友', '同学', '伙伴', '少年'] },
  { id: 'kid-self', name: '写我自己', group: '写人', scenes: ['tongnian', 'qiuqian'], kw: ['我', '童年', '小时候', '长大'] },
  // 写事 4
  { id: 'kid-festival', name: '写过节日', group: '写事', scenes: ['nianfan', 'zhongqiu', 'yanhuo', 'laba', 'dongzhi'], kw: ['节', '过年', '团圆', '烟花', '灯笼'] },
  { id: 'kid-school', name: '写校园生活', group: '写事', scenes: ['tongnian', 'qiuqian'], kw: ['校园', '上学', '课堂', '读书', '下课', '同学'] },
  { id: 'kid-travel', name: '写旅行出游', group: '写事', scenes: ['taqing', 'lvxing', 'luying', 'dengshan'], kw: ['旅行', '春游', '出游', '路上', '风景'] },
  { id: 'kid-hometown', name: '写家乡', group: '写事', scenes: ['sixiang'], kw: ['家乡', '故乡', '老家', '村', '巷'] },
  // 心情 6
  { id: 'kid-happy', name: '写开心', group: '心情', scenes: ['yanhuo', 'qiuqian', 'tongnian'], kw: ['喜', '乐', '笑', '欢', '开心'] },
  { id: 'kid-sad', name: '写难过', group: '心情', scenes: ['lisi'], kw: ['泪', '悲', '难过', '伤心', '哭'] },
  { id: 'kid-angry', name: '写生气', group: '心情', scenes: [], kw: ['怒', '生气', '气冲冲', '嗔'] },
  { id: 'kid-afraid', name: '写害怕', group: '心情', scenes: [], kw: ['怕', '惊', '恐', '吓'] },
  { id: 'kid-nervous', name: '写紧张', group: '心情', moods: ['jinzhang', 'tante', 'jiaolv'], scenes: [], kw: ['紧张', '心跳', '忐忑', '屏息', '心慌', '慌张', '拘谨', '手心', '不敢喘'] },
  { id: 'kid-brave', name: '写勇敢', group: '心情', scenes: ['dengding', 'kuangye'], kw: ['勇', '敢', '不怕', '无畏', '向前'] },
]

/** 给一条词句判定命中哪些小朋友场景；成人场景组里的句子不进小朋友视图。 */
export function matchKidScenes(piece, sceneGroupById) {
  const hit = []
  const scenes = piece.scenes || piece.s || []
  for (const id of scenes) {
    if (ADULT_GROUPS.includes(sceneGroupById[id])) return []
  }
  const hay = `${piece.text || ''} ${piece.translation || ''}`
  for (const k of KID_SCENES) {
    const byScene = scenes.some(id => k.scenes.includes(id))
    const byMood = (k.moods || []).some(m => (piece.moods || []).includes(m))
    const byKw = k.kw.some(w => hay.includes(w))
    if (byScene || byMood || byKw) hit.push(k.id)
    if (hit.length >= 3) break
  }
  return hit
}