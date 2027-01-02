export interface WallpaperPreset {
  id: string;
  name: string;
  nameEn: string;
  src: string;
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  { id: 'bg-1', name: '黄金海岸', nameEn: 'Golden Seashore', src: './static/images/backgrounds/1.jpg' },
  { id: 'bg-10', name: '极光星空', nameEn: 'Northern Lights', src: './static/images/backgrounds/10.jpg' },
  { id: 'bg-2', name: '松林湖泊', nameEn: 'Pine Lake', src: './static/images/backgrounds/2.jpg' },
  { id: 'bg-3', name: '迷雾森林', nameEn: 'Misty Forest', src: './static/images/backgrounds/3.jpg' },
  { id: 'bg-4', name: '布莱埃斯湖', nameEn: 'Alpine Lake', src: './static/images/backgrounds/4.jpg' },
  { id: 'bg-5', name: '日照山谷', nameEn: 'Sunlit Mountains', src: './static/images/backgrounds/5.jpg' },
  { id: 'bg-6', name: '林间晨光', nameEn: 'Forest Sun Rays', src: './static/images/backgrounds/6.jpg' },
  { id: 'bg-7', name: '优胜美地雪山', nameEn: 'Yosemite Winter', src: './static/images/backgrounds/7.jpg' },
  { id: 'bg-8', name: '冰岛黑沙滩', nameEn: 'Vestrahorn Beach', src: './static/images/backgrounds/8.jpg' },
  { id: 'bg-9', name: '群山日落倒影', nameEn: 'Mountain Sunset', src: './static/images/backgrounds/9.jpg' },
];

export type PresetSiteCategoryId =
  | 'ai'
  | 'productivity'
  | 'storage_mail'
  | 'education'
  | 'social'
  | 'video'
  | 'music'
  | 'entertainment'
  | 'news'
  | 'shopping'
  | 'lifestyle'
  | 'travel'
  | 'finance'
  | 'graphic'
  | 'technology'
  | 'search_apps';

export interface PresetSite {
  title: string;
  url: string;
  background: string;
  iconBg?: string;
  icon?: string;
  category: PresetSiteCategoryId;
}

export const PRESET_SITE_CATEGORIES: {
  id: PresetSiteCategoryId;
  labelZh: string;
  labelEn: string;
  icon: string;
}[] = [
  { id: 'ai', labelZh: 'AI 智能', labelEn: 'AI', icon: './static/svg/magic-wand.svg' },
  { id: 'productivity', labelZh: '效率', labelEn: 'Productivity', icon: './static/svg/rocket-lunch.svg' },
  { id: 'storage_mail', labelZh: '邮箱与云盘', labelEn: 'Mail & Cloud', icon: './static/svg/cloud-download-alt.svg' },
  { id: 'education', labelZh: '学习与百科', labelEn: 'Learning', icon: './static/svg/notes-icon.svg' },
  { id: 'social', labelZh: '社交', labelEn: 'Social', icon: './static/svg/social.svg' },
  { id: 'video', labelZh: '视频与直播', labelEn: 'Video & Live', icon: './static/svg/window-alt.svg' },
  { id: 'music', labelZh: '音乐与播客', labelEn: 'Music & Podcasts', icon: './static/svg/entertainment.svg' },
  { id: 'entertainment', labelZh: '游戏与趣味', labelEn: 'Games & Fun', icon: './static/svg/star.svg' },
  { id: 'news', labelZh: '新闻与博客', labelEn: 'News & Blogs', icon: './static/svg/news.svg' },
  { id: 'shopping', labelZh: '购物', labelEn: 'Shopping', icon: './static/svg/shopping-cart.svg' },
  { id: 'lifestyle', labelZh: '生活', labelEn: 'Lifestyle', icon: './static/svg/lifestyle.svg' },
  { id: 'travel', labelZh: '出行', labelEn: 'Travel', icon: './static/svg/travel.svg' },
  { id: 'finance', labelZh: '金融', labelEn: 'Finance', icon: './static/svg/bank.svg' },
  { id: 'graphic', labelZh: '设计', labelEn: 'Graphic', icon: './static/svg/palette.svg' },
  { id: 'technology', labelZh: '科技', labelEn: 'Technology', icon: './static/svg/monitor-02.svg' },
  { id: 'search_apps', labelZh: '搜索与应用', labelEn: 'Search & Apps', icon: './static/svg/search.svg' },
];

export const PRESET_SITES: PresetSite[] = [
  // AI
  { title: '千问', url: 'https://www.qianwen.com/', background: '#082DFF', iconBg: '#082dff', icon: './static/images/bookmarks/qwen.svg', category: 'ai' },
  { title: 'Kimi', url: 'https://www.kimi.com/', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/kimi.svg', category: 'ai' },
  { title: 'DeepSeek', url: 'https://chat.deepseek.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/deepseek.svg', category: 'ai' },
  { title: 'Gemini', url: 'https://gemini.google.com', background: '#4285F4', iconBg: '#ffffff', icon: './static/images/bookmarks/gemini.webp', category: 'ai' },
  { title: 'Grok', url: 'https://grok.com/', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/grok.svg', category: 'ai' },
  { title: '豆包', url: 'https://www.doubao.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/doubao.svg', category: 'ai' },
  { title: 'Mimo', url: 'https://mimo.mi.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/mimo.svg', category: 'ai' },
  { title: 'Google AI Studio', url: 'https://aistudio.google.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-ai-studio.svg', category: 'ai' },
  { title: 'NotebookLM', url: 'https://notebooklm.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/notebooklm.svg', category: 'ai' },
  { title: 'MiniMax', url: 'https://code.minimax.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/minimax.svg', category: 'ai' },
  { title: '海螺视频', url: 'https://hailuoai.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/hailuo.svg', category: 'ai' },
  { title: 'Qwen Studio', url: 'https://chat.qwen.ai/', background: '#082DFF', iconBg: '#082dff', icon: './static/images/bookmarks/qwen.svg', category: 'ai' },
  { title: 'MiniMax Agent', url: 'https://agent.minimax.io/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/minimax.svg', category: 'ai' },
  { title: 'Manus', url: 'https://manus.im/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/manus.svg', category: 'ai' },
  { title: 'Muse', url: 'https://meta.ai/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/muse.svg', category: 'ai' },
  { title: 'Claude', url: 'https://claude.ai/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/claude.svg', category: 'ai' },
  { title: 'ChatGPT', url: 'https://chatgpt.com', background: '#10A37F', iconBg: '#ffffff', icon: './static/images/bookmarks/chatgpt.webp', category: 'ai' },
  { title: '智谱AI', url: 'https://chatglm.cn', background: '#3B66FF', iconBg: '#ffffff', icon: './static/images/bookmarks/zhipuai.webp', category: 'ai' },
  { title: '腾讯元宝', url: 'https://yuanbao.tencent.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/yuanbao.svg', category: 'ai' },
  { title: '讯飞星火', url: 'https://xinghuo.xfyun.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/xinghuo.svg', category: 'ai' },
  { title: '秘塔AI搜索', url: 'https://metaso.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/metaso.png', category: 'ai' },
  { title: '文心一言', url: 'https://yiyan.baidu.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/yiyan.svg', category: 'ai' },
  { title: '文心一格', url: 'https://yige.baidu.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/yiyan.svg', category: 'ai' },
  { title: '扣子', url: 'https://www.coze.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/coze.svg', category: 'ai' },
  { title: 'Perplexity', url: 'https://www.perplexity.ai/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/perplexity.svg', category: 'ai' },
  { title: 'Hugging Face', url: 'https://huggingface.co/', background: '#FFD21E', iconBg: '#ffffff', icon: './static/images/bookmarks/huggingface.svg', category: 'ai' },
  { title: 'Suno', url: 'https://suno.com/', background: '#000000', iconBg: '#ffffff', icon: './static/images/bookmarks/suno.svg', category: 'ai' },
  { title: 'Midjourney', url: 'https://www.midjourney.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/midjourney.svg', category: 'ai' },

  // Productivity
  { title: '备忘录', url: 'tabos://app/notes', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/svg/widgets/notes.svg', category: 'productivity' },
  { title: '提醒事项', url: 'tabos://app/reminders', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/svg/widgets/reminders.svg', category: 'productivity' },
  { title: '日历', url: 'tabos://app/calendar', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/svg/widgets/calendar.svg', category: 'productivity' },
  { title: '计算器', url: 'tabos://app/calculator', background: '#D4D4D2', iconBg: '#d4d4d2', icon: './static/svg/widgets/calculator.svg', category: 'productivity' },
  { title: '翻译', url: 'tabos://app/translate', background: '#141414', iconBg: '#141414', icon: './static/svg/widgets/translate.svg', category: 'productivity' },
  { title: '邮件', url: 'tabos://app/mail', background: '#0A7BF5', iconBg: '#0a7bf5', icon: './static/svg/widgets/mail.svg', category: 'storage_mail' },
  { title: '天气', url: 'tabos://app/weather', background: '#1D6FF2', iconBg: '#1d6ff2', icon: './static/svg/widgets/weather.svg', category: 'lifestyle' },
  { title: 'Notion', url: 'https://www.notion.so', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/notion.svg', category: 'productivity' },
  { title: '语雀', url: 'https://www.yuque.com', background: '#25B864', iconBg: '#07b26a', icon: './static/images/bookmarks/yuque.svg', category: 'productivity' },
  { title: '腾讯文档', url: 'https://docs.qq.com', background: '#1E6FFF', iconBg: '#1e6fff', icon: './static/images/bookmarks/qq-docs.png', category: 'productivity' },
  { title: '金山文档', url: 'https://www.kdocs.cn', background: '#417FF9', iconBg: '#ffffff', icon: './static/images/bookmarks/kdocs.png', category: 'productivity' },
  { title: 'Google Docs', url: 'https://docs.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-docs.svg', category: 'productivity' },
  { title: 'Google Sheets', url: 'https://sheets.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-sheets.svg', category: 'productivity' },
  { title: 'Google Slides', url: 'https://slides.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-slides.svg', category: 'productivity' },
  { title: 'Google Keep', url: 'https://keep.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-keep.svg', category: 'productivity' },
  { title: 'Google 日历', url: 'https://calendar.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-calendar.svg', category: 'productivity' },
  { title: 'Google 翻译', url: 'https://translate.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-translate.svg', category: 'productivity' },
  { title: '微软翻译', url: 'https://www.bing.com/translator', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/microsoft-translate.svg', category: 'productivity' },
  { title: '百度翻译', url: 'https://fanyi.baidu.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/baidu-translate.svg', category: 'productivity' },
  { title: '有道翻译', url: 'https://fanyi.youdao.com', background: '#FC011A', iconBg: '#fc011a', icon: './static/images/bookmarks/youdao-translate.svg', category: 'productivity' },
  { title: 'Trello', url: 'https://trello.com', background: '#0079BF', iconBg: '#0079bf', icon: './static/images/bookmarks/trello.svg', category: 'productivity' },
  { title: 'LastPass', url: 'https://www.lastpass.com', background: '#D32D27', iconBg: '#d32d27', icon: './static/images/bookmarks/lastpass.svg', category: 'productivity' },
  { title: 'FlowUs', url: 'https://flowus.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/flowus.png', category: 'productivity' },
  { title: 'ProcessOn', url: 'https://www.processon.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/processon.png', category: 'productivity' },
  { title: 'XMind CN', url: 'https://xmind.cn/', background: '#FF3C00', iconBg: '#ff3c00', icon: './static/images/bookmarks/xmind.svg', category: 'productivity' },
  { title: 'XMind', url: 'https://xmind.app/', background: '#FF3C00', iconBg: '#ff3c00', icon: './static/images/bookmarks/xmind.svg', category: 'productivity' },
  { title: 'boardmix', url: 'https://boardmix.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/boardmix.png', category: 'productivity' },
  { title: '石墨文档', url: 'https://shimo.im/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/shimo.png', category: 'productivity' },
  { title: 'DeepL 翻译', url: 'https://www.deepl.com/', background: '#0F2B46', iconBg: '#ffffff', icon: './static/images/bookmarks/deepl.svg', category: 'productivity' },
  { title: '百度文库', url: 'https://wenku.baidu.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/baidu-wenku.png', category: 'productivity' },
  { title: '百度脑图', url: 'https://naotu.baidu.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/baidu-naotu.png', category: 'productivity' },
  { title: '飞书', url: 'https://www.feishu.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/feishu.png', category: 'productivity' },
  { title: 'Linear', url: 'https://linear.app/', background: '#5E6AD2', iconBg: '#ffffff', icon: './static/images/bookmarks/linear.svg', category: 'productivity' },
  { title: 'Slack', url: 'https://slack.com/', background: '#4A154B', iconBg: '#ffffff', icon: './static/images/bookmarks/slack.svg', category: 'productivity' },
  { title: 'Overleaf', url: 'https://www.overleaf.com/', background: '#47A141', iconBg: '#ffffff', icon: './static/images/bookmarks/overleaf.svg', category: 'productivity' },
  { title: 'Excalidraw', url: 'https://excalidraw.com/', background: '#6965DB', iconBg: '#ffffff', icon: './static/images/bookmarks/excalidraw.svg', category: 'productivity' },
  { title: '微信文件传输', url: 'https://filehelper.weixin.qq.com', background: '#07C160', iconBg: '#07c160', icon: './static/images/bookmarks/wxfilehelper.png', category: 'productivity' },

  // Mail & Cloud
  { title: 'Gmail', url: 'https://mail.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/gmail.svg', category: 'storage_mail' },
  { title: 'QQ 邮箱', url: 'https://mail.qq.com', background: '#F0F4FA', iconBg: '#f0f4fa', icon: './static/images/bookmarks/qqmail.svg', category: 'storage_mail' },
  { title: 'Outlook', url: 'https://outlook.live.com', background: '#F0F6FF', iconBg: '#f0f6ff', icon: './static/images/bookmarks/outlook.svg', category: 'storage_mail' },
  { title: '网易邮箱', url: 'https://mail.163.com', background: '#D43C33', iconBg: '#ffffff', icon: './static/images/bookmarks/mail163.png', category: 'storage_mail' },
  { title: 'iCloud', url: 'https://www.icloud.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/icloud.svg', category: 'storage_mail' },
  { title: 'Google Drive', url: 'https://drive.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-drive.svg', category: 'storage_mail' },
  { title: '百度网盘', url: 'https://pan.baidu.com', background: '#06A7FF', iconBg: '#ffffff', icon: './static/images/bookmarks/baidu-pan.png', category: 'storage_mail' },
  { title: '阿里云盘', url: 'https://www.alipan.com', background: '#637DFF', iconBg: '#637dff', icon: './static/images/bookmarks/alipan.png', category: 'storage_mail' },
  { title: '夸克网盘', url: 'https://pan.quark.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/quark.png', category: 'storage_mail' },
  { title: '迅雷云盘', url: 'https://pan.xunlei.com/', background: '#007DFF', iconBg: '#ffffff', icon: './static/images/bookmarks/xunlei.png', category: 'storage_mail' },
  { title: 'Dropbox', url: 'https://www.dropbox.com/', background: '#0061FF', iconBg: '#ffffff', icon: './static/images/bookmarks/dropbox.svg', category: 'storage_mail' },
  { title: 'OneDrive', url: 'https://onedrive.live.com/', background: '#0078D4', iconBg: '#ffffff', icon: './static/images/bookmarks/onedrive.svg', category: 'storage_mail' },
  { title: 'Google Photos', url: 'https://photos.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-photos.svg', category: 'storage_mail' },

  // Learning
  { title: '多邻国', url: 'https://www.duolingo.cn', background: '#50C800', iconBg: '#50c800', icon: './static/images/bookmarks/duolingo.svg', category: 'education' },
  { title: '中国大学 MOOC', url: 'https://www.icourse163.org/', background: '#00C758', iconBg: '#ffffff', icon: './static/images/bookmarks/icourse163.png', category: 'education' },
  { title: '考试宝', url: 'https://www.kaoshibao.com/', background: '#3B66FF', iconBg: '#3b66ff', icon: './static/images/bookmarks/kaoshibao.png', category: 'education' },
  { title: '微信读书', url: 'https://weread.qq.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/weread.png', category: 'education' },
  { title: '番茄小说', url: 'https://fanqienovel.com/', background: '#FF6A00', iconBg: '#ffffff', icon: './static/images/bookmarks/fanqienovel.png', category: 'education' },
  { title: '百度百科', url: 'https://baike.baidu.com/', background: '#2932E1', iconBg: '#2932e1', icon: './static/images/bookmarks/baidu-baike.svg', category: 'education' },
  { title: '百度知道', url: 'https://zhidao.baidu.com/', background: '#00C281', iconBg: '#00c281', icon: './static/images/bookmarks/baidu-zhidao.svg', category: 'education' },
  { title: '百度学术', url: 'https://xueshu.baidu.com/', background: '#3B66FF', iconBg: '#3b66ff', icon: './static/images/bookmarks/baidu-xueshu.svg', category: 'education' },
  { title: '百度经验', url: 'https://jingyan.baidu.com/', background: '#00B5AD', iconBg: '#00b5ad', icon: './static/images/bookmarks/baidu-jingyan.svg', category: 'education' },
  { title: '谷歌学术', url: 'https://scholar.google.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-scholar.svg', category: 'education' },
  { title: '中国知网', url: 'https://www.cnki.net/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/cnki.png', category: 'education' },
  { title: '维普网', url: 'https://www.cqvip.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/cqvip.png', category: 'education' },
  { title: '万方数据', url: 'https://www.wanfangdata.com.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/wanfang.png', category: 'education' },
  { title: 'arXiv', url: 'https://arxiv.org/', background: '#B31B1B', iconBg: '#ffffff', icon: './static/images/bookmarks/arxiv.svg', category: 'education' },
  { title: '起点中文网', url: 'https://www.qidian.com/', background: '#ED4259', iconBg: '#ffffff', icon: './static/images/bookmarks/qidian.png', category: 'education' },
  { title: 'Wikipedia', url: 'https://www.wikipedia.org', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/wikipedia.svg', category: 'education' },
  { title: 'Quora', url: 'https://www.quora.com', background: '#485460', iconBg: '#b92927', icon: './static/images/bookmarks/quora.png', category: 'education' },

  // Social
  { title: '小红书', url: 'https://www.xiaohongshu.com', background: '#FF2442', iconBg: '#ff2442', icon: './static/images/bookmarks/xiaohongshu.png', category: 'social' },
  { title: '微博', url: 'https://weibo.com', background: '#E6162D', iconBg: '#ffffff', icon: './static/images/bookmarks/weibo.svg', category: 'social' },
  { title: '知乎', url: 'https://www.zhihu.com', background: '#0066FF', iconBg: '#0066ff', icon: './static/images/bookmarks/zhihu.svg', category: 'social' },
  { title: '豆瓣', url: 'https://www.douban.com', background: '#007722', iconBg: '#00b51d', icon: './static/images/bookmarks/douban.svg', category: 'social' },
  { title: '贴吧', url: 'https://tieba.baidu.com', background: '#3385FF', iconBg: '#ffffff', icon: './static/images/bookmarks/tieba.svg', category: 'social' },
  { title: '即刻', url: 'https://web.okjike.com', background: '#FFE411', iconBg: '#ffe411', icon: './static/images/bookmarks/jike.svg', category: 'social' },
  { title: 'Instagram', url: 'https://www.instagram.com', background: '#FFDD59', iconBg: '#000000', icon: './static/images/bookmarks/instagram.png', category: 'social' },
  { title: 'Facebook', url: 'https://www.facebook.com', background: '#0866FF', iconBg: '#0866ff', icon: './static/images/bookmarks/facebook.svg', category: 'social' },
  { title: 'X', url: 'https://x.com', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/x.webp', category: 'social' },
  { title: 'Discord', url: 'https://discord.com', background: '#5758BB', iconBg: '#5865f2', icon: './static/images/bookmarks/discord.svg', category: 'social' },
  { title: 'Telegram', url: 'https://web.telegram.org', background: '#26A5E4', iconBg: '#26a5e4', icon: './static/images/bookmarks/telegram.svg', category: 'social' },
  { title: 'Linkedin', url: 'https://www.linkedin.com', background: '#4BCFFA', iconBg: '#0068a7', icon: './static/images/bookmarks/linkedin.png', category: 'social' },
  { title: 'Reddit', url: 'https://www.reddit.com', background: '#FF4500', iconBg: '#ffffff', icon: './static/images/bookmarks/reddit.svg', category: 'social' },
  { title: 'TikTok', url: 'https://www.tiktok.com', background: '#9980FA', iconBg: '#000000', icon: './static/images/bookmarks/tiktok.png', category: 'social' },
  { title: 'Snapchat', url: 'https://www.snapchat.com', background: '#FFA801', iconBg: '#fffc00', icon: './static/images/bookmarks/snapchat.png', category: 'social' },
  { title: 'Tinder', url: 'https://tinder.com', background: '#FF5E57', iconBg: '#fd4f67', icon: './static/images/bookmarks/tinder.png', category: 'social' },

  // Video & Live
  { title: '哔哩哔哩', url: 'https://www.bilibili.com', background: '#FB7299', iconBg: '#f4518c', icon: './static/images/bookmarks/bilibili.svg', category: 'video' },
  { title: 'YouTube', url: 'https://www.youtube.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/youtube.svg', category: 'video' },
  { title: '抖音', url: 'https://www.douyin.com', background: '#161823', iconBg: '#111111', icon: './static/images/bookmarks/douyin.webp', category: 'video' },
  { title: '快手', url: 'https://www.kuaishou.com', background: '#FF6734', iconBg: '#ff6734', icon: './static/images/bookmarks/kuaishou.svg', category: 'video' },
  { title: '爱奇艺', url: 'https://www.iqiyi.com', background: '#00BE06', iconBg: '#42bc56', icon: './static/images/bookmarks/iqiyi.webp', category: 'video' },
  { title: '腾讯视频', url: 'https://v.qq.com', background: '#FF6E00', iconBg: '#ffffff', icon: './static/images/bookmarks/vqq.webp', category: 'video' },
  { title: '芒果TV', url: 'https://www.mgtv.com/', background: '#FF6600', iconBg: '#ffffff', icon: './static/images/bookmarks/mgtv.png', category: 'video' },
  { title: '红果短剧', url: 'https://www.hongguoduanju.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/hongguo.png', category: 'video' },
  { title: 'Netflix', url: 'https://www.netflix.com', background: '#141414', iconBg: '#141414', icon: './static/images/bookmarks/netflix.svg', category: 'video' },
  { title: 'Apple TV', url: 'https://tv.apple.com', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/apple-tv.svg', category: 'video' },
  { title: 'Twitch', url: 'https://www.twitch.tv', background: '#9146FF', iconBg: '#9146ff', icon: './static/images/bookmarks/twitch.svg', category: 'video' },
  { title: 'Vimeo', url: 'https://www.vimeo.com', background: '#006266', iconBg: '#0facf1', icon: './static/images/bookmarks/vimeo.png', category: 'video' },
  { title: '斗鱼', url: 'https://www.douyu.com', background: '#FF5D23', iconBg: '#ff5d23', icon: './static/images/bookmarks/douyu.png', category: 'video' },
  { title: '虎牙', url: 'https://www.huya.com', background: '#FF9600', iconBg: '#ffffff', icon: './static/images/bookmarks/huya.png', category: 'video' },
  { title: 'IMDb', url: 'https://www.imdb.com', background: '#FDA7DF', iconBg: '#f5c517', icon: './static/images/bookmarks/imdb.png', category: 'video' },

  // Music & Podcasts
  { title: '网易云音乐', url: 'https://music.163.com', background: '#C20C0C', iconBg: '#e60026', icon: './static/images/bookmarks/music163.svg', category: 'music' },
  { title: 'QQ 音乐', url: 'https://y.qq.com', background: '#31C27C', iconBg: '#ffffff', icon: './static/images/bookmarks/qqmusic.png', category: 'music' },
  { title: '酷狗音乐', url: 'https://www.kugou.com', background: '#006CFF', iconBg: '#006cff', icon: './static/images/bookmarks/kugou.svg', category: 'music' },
  { title: '汽水音乐', url: 'https://music.douyin.com', background: '#161823', iconBg: '#000000', icon: './static/images/bookmarks/qishui.svg', category: 'music' },
  { title: 'Spotify', url: 'https://open.spotify.com', background: '#121212', iconBg: '#121212', icon: './static/images/bookmarks/spotify.svg', category: 'music' },
  { title: 'Apple Music', url: 'https://music.apple.com', background: '#FA233B', iconBg: '#fa233b', icon: './static/images/bookmarks/apple-music.svg', category: 'music' },
  { title: 'YouTube Music', url: 'https://music.youtube.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/youtube-music.svg', category: 'music' },
  { title: 'SoundCloud', url: 'https://www.soundcloud.com', background: '#FFC312', iconBg: '#ff5300', icon: './static/images/bookmarks/soundcloud.png', category: 'music' },
  { title: 'Apple 播客', url: 'https://podcasts.apple.com', background: '#9933CC', iconBg: '#9933cc', icon: './static/images/bookmarks/apple-podcasts.svg', category: 'music' },
  { title: 'Shazam', url: 'https://www.shazam.com', background: '#0088FF', iconBg: '#0088ff', icon: './static/images/bookmarks/shazam.svg', category: 'music' },
  { title: '喜马拉雅', url: 'https://www.ximalaya.com/', background: '#FC5832', iconBg: '#ffffff', icon: './static/images/bookmarks/ximalaya.png', category: 'music' },

  // Games & Fun
  { title: 'Steam', url: 'https://www.steampowered.com', background: '#A3CB38', iconBg: '#171a21', icon: './static/images/bookmarks/steam.png', category: 'entertainment' },
  { title: '4399小游戏', url: 'https://www.4399.com/', background: '#00C800', iconBg: '#00c800', icon: './static/images/bookmarks/4399.png', category: 'entertainment' },
  { title: '7k7k小游戏', url: 'https://www.7k7k.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/7k7k.png', category: 'entertainment' },
  { title: 'TapTap', url: 'https://www.taptap.cn/', background: '#15C5CE', iconBg: '#15c5ce', icon: './static/images/bookmarks/taptap.png', category: 'entertainment' },
  { title: 'WeGame', url: 'https://www.wegame.com.cn/', background: '#FFC400', iconBg: '#ffc400', icon: './static/images/bookmarks/wegame.svg', category: 'entertainment' },
  { title: '小黑盒', url: 'https://www.xiaoheihe.cn/', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/xiaoheihe.png', category: 'entertainment' },
  { title: '游民星空', url: 'https://www.gamersky.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/gamersky.png', category: 'entertainment' },
  { title: '3DMGAME', url: 'https://www.3dmgame.com/', background: '#FFE76E', iconBg: '#ffe76e', icon: './static/images/bookmarks/3dmgame.png', category: 'entertainment' },
  { title: 'NGA玩家社区', url: 'https://bbs.nga.cn/', background: '#FFF2C2', iconBg: '#fff2c2', icon: './static/images/bookmarks/nga.png', category: 'entertainment' },
  { title: '米游社', url: 'https://www.miyoushe.com/', background: '#6EDFFF', iconBg: '#6edfff', icon: './static/images/bookmarks/miyoushe.png', category: 'entertainment' },
  { title: 'B站游戏中心', url: 'https://game.bilibili.com/', background: '#00AEEC', iconBg: '#00aeec', icon: './static/images/bookmarks/biligame.svg', category: 'entertainment' },
  { title: 'Epic Games', url: 'https://store.epicgames.com/zh-CN/', background: '#1E1E22', iconBg: '#1e1e22', icon: './static/images/bookmarks/epicgames.svg', category: 'entertainment' },
  { title: '9GAG', url: 'https://9gag.com', background: '#D980FA', iconBg: '#000000', icon: './static/images/bookmarks/9gag.png', category: 'entertainment' },

  // News & Blogs
  { title: 'IT之家', url: 'https://www.ithome.com', background: '#D22222', iconBg: '#ffffff', icon: './static/images/bookmarks/ithome.png', category: 'news' },
  { title: '澎湃新闻', url: 'https://www.thepaper.cn', background: '#00A5E3', iconBg: '#ffffff', icon: './static/images/bookmarks/thepaper.png', category: 'news' },
  { title: '36氪', url: 'https://36kr.com', background: '#1F63FF', iconBg: '#1f63ff', icon: './static/images/bookmarks/36kr.png', category: 'news' },
  { title: '虎嗅', url: 'https://www.huxiu.com', background: '#222222', iconBg: '#ffffff', icon: './static/images/bookmarks/huxiu.png', category: 'news' },
  { title: '少数派', url: 'https://sspai.com', background: '#D7191A', iconBg: '#ffffff', icon: './static/images/bookmarks/sspai.png', category: 'news' },
  { title: '今日热榜', url: 'https://tophub.today/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/tophub.png', category: 'news' },
  { title: '微信公众平台', url: 'https://mp.weixin.qq.com/', background: '#07C160', iconBg: '#ffffff', icon: './static/images/bookmarks/mp-weixin.png', category: 'news' },
  { title: 'Financial Times', url: 'https://www.ft.com', background: '#FCD0B1', iconBg: '#fcd0b1', icon: './static/images/bookmarks/ft.svg', category: 'news' },
  { title: 'Medium', url: 'https://www.medium.com', background: '#A3CB38', iconBg: '#000000', icon: './static/images/bookmarks/medium.png', category: 'news' },
  { title: 'TechCrunch', url: 'https://www.techcrunch.com', background: '#1B1464', iconBg: '#099e00', icon: './static/images/bookmarks/techcrunch.png', category: 'news' },
  { title: 'Mashable', url: 'https://www.mashable.com', background: '#0BE881', iconBg: '#00aeef', icon: './static/images/bookmarks/mashable.png', category: 'news' },
  { title: 'CNET', url: 'https://www.cnet.com', background: '#0652DD', iconBg: '#cc0000', icon: './static/images/bookmarks/cnet.png', category: 'news' },
  { title: 'Hacker News', url: 'https://news.ycombinator.com', background: '#FF6600', iconBg: '#ff6600', icon: './static/images/bookmarks/hackernews.svg', category: 'news' },

  // Shopping
  { title: '淘宝', url: 'https://www.taobao.com', background: '#FF5000', iconBg: '#ff5000', icon: './static/images/bookmarks/taobao.svg', category: 'shopping' },
  { title: '京东', url: 'https://www.jd.com', background: '#E1251B', iconBg: '#f53415', icon: './static/images/bookmarks/jd.svg', category: 'shopping' },
  { title: '天猫', url: 'https://www.tmall.com', background: '#FF0036', iconBg: '#ff0036', icon: './static/images/bookmarks/tmall.png', category: 'shopping' },
  { title: '拼多多', url: 'https://www.pinduoduo.com/', background: '#E02E24', iconBg: '#ffffff', icon: './static/images/bookmarks/pinduoduo.png', category: 'shopping' },
  { title: '1688', url: 'https://www.1688.com/', background: '#FF6A00', iconBg: '#ffffff', icon: './static/images/bookmarks/1688.png', category: 'shopping' },
  { title: '什么值得买', url: 'https://www.smzdm.com', background: '#F04848', iconBg: '#ffffff', icon: './static/images/bookmarks/smzdm.png', category: 'shopping' },
  { title: '小米有品', url: 'https://www.xiaomiyoupin.com', background: '#845F3F', iconBg: '#b8945c', icon: './static/images/bookmarks/xiaomiyoupin.png', category: 'shopping' },
  { title: '小米商城', url: 'https://www.mi.com/shop', background: '#FF6A00', iconBg: '#ff6a00', icon: './static/images/bookmarks/xiaomi.svg', category: 'shopping' },
  { title: 'Apple 官网', url: 'https://www.apple.com.cn', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/apple.svg', category: 'shopping' },
  { title: 'Amazon', url: 'https://www.amazon.com', background: '#232F3E', iconBg: '#232f3e', icon: './static/images/bookmarks/amazon.svg', category: 'shopping' },
  { title: 'AliExpress', url: 'https://www.aliexpress.com', background: '#FDA7DF', iconBg: '#e62a04', icon: './static/images/bookmarks/aliexpress.png', category: 'shopping' },
  { title: 'Walmart', url: 'https://www.walmart.com', background: '#808E9B', iconBg: '#007cc6', icon: './static/images/bookmarks/walmart.png', category: 'shopping' },
  { title: 'Best Buy', url: 'https://www.bestbuy.com', background: '#0045be', iconBg: '#0045be', icon: './static/images/bookmarks/bestbuy.png', category: 'shopping' },
  { title: 'Wish', url: 'https://www.wish.com', background: '#009432', iconBg: '#2fb7ec', icon: './static/images/bookmarks/wish.png', category: 'shopping' },

  // Lifestyle
  { title: '大众点评', url: 'https://www.dianping.com', background: '#FF6633', iconBg: '#ff6633', icon: './static/images/bookmarks/dianping.png', category: 'lifestyle' },
  { title: '58同城', url: 'https://www.58.com', background: '#FF552E', iconBg: '#ff552e', icon: './static/images/bookmarks/58.svg', category: 'lifestyle' },
  { title: '下厨房', url: 'https://www.xiachufang.com', background: '#DD3915', iconBg: '#ffffff', icon: './static/images/bookmarks/xiachufang.png', category: 'lifestyle' },
  { title: 'Yummly', url: 'https://www.yummly.com', background: '#FF5E57', iconBg: '#e16120', icon: './static/images/bookmarks/yummly.svg', category: 'lifestyle' },
  { title: '贝壳找房', url: 'https://www.ke.com', background: '#3072F6', iconBg: '#3072f6', icon: './static/images/bookmarks/ke.png', category: 'lifestyle' },
  { title: 'IKEA', url: 'https://www.ikea.com', background: '#1289A7', iconBg: '#00aeef', icon: './static/images/bookmarks/ikea.png', category: 'lifestyle' },

  // Travel
  { title: '高德地图', url: 'https://www.amap.com', background: '#0091FF', iconBg: '#ffffff', icon: './static/images/bookmarks/amap.png', category: 'travel' },
  { title: '百度地图', url: 'https://map.baidu.com', background: '#3385FF', iconBg: '#ffffff', icon: './static/images/bookmarks/baidumap.png', category: 'travel' },
  { title: 'Google 地图', url: 'https://maps.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-maps.png', category: 'travel' },
  { title: '谷歌地球', url: 'https://earth.google.com', background: '#4285F4', iconBg: '#ffffff', icon: './static/images/bookmarks/google-earth.svg', category: 'travel' },
  { title: '携程', url: 'https://www.ctrip.com', background: '#0086F6', iconBg: '#0086f6', icon: './static/images/bookmarks/ctrip.png', category: 'travel' },
  { title: '12306', url: 'https://www.12306.cn', background: '#3B99FC', iconBg: '#00a8f3', icon: './static/images/bookmarks/12306.png', category: 'travel' },
  { title: '飞猪', url: 'https://www.fliggy.com', background: '#FFC900', iconBg: '#ffffff', icon: './static/images/bookmarks/fliggy.png', category: 'travel' },
  { title: '去哪儿', url: 'https://www.qunar.com', background: '#00BCD4', iconBg: '#00bcd4', icon: './static/images/bookmarks/qunar.png', category: 'travel' },
  { title: '同程旅行', url: 'https://www.ly.com', background: '#20B759', iconBg: '#20b759', icon: './static/images/bookmarks/ly.png', category: 'travel' },
  { title: '智行', url: 'https://www.suanya.com', background: '#1677FF', iconBg: '#1677ff', icon: './static/images/bookmarks/suanya.png', category: 'travel' },
  { title: '途牛', url: 'https://www.tuniu.com', background: '#FF8800', iconBg: '#ff8800', icon: './static/images/bookmarks/tuniu.png', category: 'travel' },
  { title: '马蜂窝', url: 'https://www.mafengwo.cn', background: '#FFDB00', iconBg: '#ffdb00', icon: './static/images/bookmarks/mafengwo.png', category: 'travel' },
  { title: 'Airbnb', url: 'https://www.airbnb.com', background: '#FF385C', iconBg: '#ff5a5f', icon: './static/images/bookmarks/airbnb.svg', category: 'travel' },
  { title: 'Booking', url: 'https://www.booking.com', background: '#003580', iconBg: '#003580', icon: './static/images/bookmarks/booking.svg', category: 'travel' },
  { title: 'TripAdvisor', url: 'https://www.tripadvisor.com', background: '#00AF86', iconBg: '#00af87', icon: './static/images/bookmarks/tripadvisor.svg', category: 'travel' },
  { title: 'Skyscanner', url: 'https://www.skyscanner.net', background: '#0770E3', iconBg: '#0770e3', icon: './static/images/bookmarks/skyscanner.png', category: 'travel' },
  { title: 'Expedia', url: 'https://www.expedia.com', background: '#FFCC00', iconBg: '#00355f', icon: './static/images/bookmarks/expedia.svg', category: 'travel' },
  { title: 'Agoda', url: 'https://www.agoda.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/agoda.png', category: 'travel' },

  // Finance
  { title: '东方财富', url: 'https://www.eastmoney.com', background: '#E63946', iconBg: '#ffffff', icon: './static/images/bookmarks/eastmoney.png', category: 'finance' },
  { title: '雪球', url: 'https://xueqiu.com', background: '#1478F0', iconBg: '#ffffff', icon: './static/images/bookmarks/xueqiu.png', category: 'finance' },
  { title: '同花顺', url: 'https://www.10jqka.com.cn', background: '#E52329', iconBg: '#ffffff', icon: './static/images/bookmarks/10jqka.png', category: 'finance' },
  { title: '财联社', url: 'https://www.cls.cn/', background: '#D81E06', iconBg: '#ffffff', icon: './static/images/bookmarks/cls.png', category: 'finance' },
  { title: 'PayPal', url: 'https://www.paypal.com', background: '#1B1464', iconBg: '#179bd7', icon: './static/images/bookmarks/paypal.png', category: 'finance' },
  { title: 'Yahoo Finance', url: 'https://finance.yahoo.com', background: '#5758BB', iconBg: '#6001d2', icon: './static/images/bookmarks/yahoo-finance.png', category: 'finance' },
  { title: 'Bloomberg', url: 'https://www.bloomberg.com', background: '#1E272E', iconBg: '#ffffff', icon: './static/images/bookmarks/bloomberg.png', category: 'finance' },
  { title: 'CoinMarketCap', url: 'https://coinmarketcap.com', background: '#0652DD', iconBg: '#3861fb', icon: './static/images/bookmarks/coinmarketcap.svg', category: 'finance' },

  // Graphic
  { title: '花瓣网', url: 'https://huaban.com', background: '#F04E51', iconBg: '#f04e51', icon: './static/images/bookmarks/huaban.png', category: 'graphic' },
  { title: '站酷', url: 'https://www.zcool.com.cn', background: '#FFE300', iconBg: '#ffffff', icon: './static/images/bookmarks/zcool.png', category: 'graphic' },
  { title: 'Figma', url: 'https://www.figma.com', background: '#1E1E1E', iconBg: '#1e1e1e', icon: './static/images/bookmarks/figma.svg', category: 'graphic' },
  { title: 'Google Stitch', url: 'https://stitch.withgoogle.com/', background: '#0A0D14', iconBg: '#0a0d14', icon: './static/images/bookmarks/google-stitch.png', category: 'graphic' },
  { title: 'Dribbble', url: 'https://dribbble.com', background: '#34E7E4', iconBg: '#ea4a87', icon: './static/images/bookmarks/dribbble.png', category: 'graphic' },
  { title: '即时设计', url: 'https://js.design', background: '#262933', iconBg: '#262933', icon: './static/images/bookmarks/jsdesign.png', category: 'graphic' },
  { title: '蓝湖', url: 'https://lanhuapp.com', background: '#2878FF', iconBg: '#ffffff', icon: './static/images/bookmarks/lanhu.png', category: 'graphic' },
  { title: 'iconfont', url: 'https://www.iconfont.cn', background: '#00F9E5', iconBg: '#ffffff', icon: './static/images/bookmarks/iconfont.svg', category: 'graphic' },
  { title: 'Behance', url: 'https://www.behance.net', background: '#1769FF', iconBg: '#1769ff', icon: './static/images/bookmarks/behance.svg', category: 'graphic' },
  { title: 'Unsplash', url: 'https://unsplash.com', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/unsplash.svg', category: 'graphic' },
  { title: 'Pinterest', url: 'https://www.pinterest.com', background: '#5758BB', iconBg: '#bb0018', icon: './static/images/bookmarks/pinterest.png', category: 'graphic' },
  { title: 'Canva 可画', url: 'https://www.canva.cn/', background: '#00C4CC', iconBg: '#ffffff', icon: './static/images/bookmarks/canva.svg', category: 'graphic' },
  { title: '稿定设计', url: 'https://www.gaoding.com/', background: '#2A63FF', iconBg: '#ffffff', icon: './static/images/bookmarks/gaoding.png', category: 'graphic' },
  { title: 'TinyPNG', url: 'https://tinypng.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/tinypng.png', category: 'graphic' },
  { title: 'remove.bg', url: 'https://www.remove.bg/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/removebg.png', category: 'graphic' },

  // Technology
  { title: 'GitHub', url: 'https://github.com', background: '#202429', iconBg: '#040000', icon: './static/images/bookmarks/github.webp', category: 'technology' },
  { title: 'Gitee', url: 'https://gitee.com', background: '#C71D23', iconBg: '#c71d23', icon: './static/images/bookmarks/gitee.svg', category: 'technology' },
  { title: '掘金', url: 'https://juejin.cn', background: '#1E80FF', iconBg: '#1e80ff', icon: './static/images/bookmarks/juejin.svg', category: 'technology' },
  { title: 'CSDN', url: 'https://www.csdn.net', background: '#FC5531', iconBg: '#fc5531', icon: './static/images/bookmarks/csdn.svg', category: 'technology' },
  { title: 'V2EX', url: 'https://www.v2ex.com', background: '#222222', iconBg: '#222222', icon: './static/images/bookmarks/v2ex.svg', category: 'technology' },
  { title: '博客园', url: 'https://www.cnblogs.com', background: '#2E7ACC', iconBg: '#ffffff', icon: './static/images/bookmarks/cnblogs.svg', category: 'technology' },
  { title: '思否', url: 'https://segmentfault.com', background: '#00965E', iconBg: '#00965e', icon: './static/images/bookmarks/segmentfault.svg', category: 'technology' },
  { title: 'Stack Overflow', url: 'https://stackoverflow.com', background: '#F97F51', iconBg: '#f48024', icon: './static/images/bookmarks/stackoverflow.svg', category: 'technology' },
  { title: 'Apple 开发者', url: 'https://developer.apple.com', background: '#1578E4', iconBg: '#1578e4', icon: './static/images/bookmarks/apple-developer.svg', category: 'technology' },
  { title: 'Google Colab', url: 'https://colab.research.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-colab.svg', category: 'technology' },
  { title: 'Product Hunt', url: 'https://www.producthunt.com', background: '#DA552F', iconBg: '#da552f', icon: './static/images/bookmarks/producthunt.svg', category: 'technology' },
  { title: 'Firebase', url: 'https://firebase.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/firebase.svg', category: 'technology' },
  { title: 'Vercel', url: 'https://vercel.com', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/vercel.svg', category: 'technology' },
  { title: 'Netlify', url: 'https://www.netlify.com', background: '#00C7B7', iconBg: '#00c7b7', icon: './static/images/bookmarks/netlify.svg', category: 'technology' },
  { title: 'Supabase', url: 'https://supabase.com', background: '#3ECF8E', iconBg: '#1c1c1c', icon: './static/images/bookmarks/supabase.webp', category: 'technology' },
  { title: '力扣', url: 'https://leetcode.cn/', background: '#FFA116', iconBg: '#ffffff', icon: './static/images/bookmarks/leetcode.svg', category: 'technology' },
  { title: 'Apifox', url: 'https://apifox.com/', background: '#F75469', iconBg: '#ffffff', icon: './static/images/bookmarks/apifox.svg', category: 'technology' },
  { title: '菜鸟教程', url: 'https://www.runoob.com/', background: '#96B97D', iconBg: '#ffffff', icon: './static/images/bookmarks/runoob.png', category: 'technology' },
  { title: '开源中国', url: 'https://www.oschina.net/', background: '#21B351', iconBg: '#ffffff', icon: './static/images/bookmarks/oschina.png', category: 'technology' },
  { title: '百度开发者搜索', url: 'https://kaifa.baidu.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/baidu-kaifa.png', category: 'technology' },
  { title: '阿里云', url: 'https://www.aliyun.com/', background: '#FF6A00', iconBg: '#ffffff', icon: './static/images/bookmarks/aliyun.svg', category: 'technology' },
  { title: '腾讯云', url: 'https://cloud.tencent.com/', background: '#00A4FF', iconBg: '#ffffff', icon: './static/images/bookmarks/tencentcloud.png', category: 'technology' },
  { title: 'MDN', url: 'https://developer.mozilla.org/', background: '#000000', iconBg: '#ffffff', icon: './static/images/bookmarks/mdn.svg', category: 'technology' },
  { title: 'GitLab', url: 'https://gitlab.com/', background: '#FC6D26', iconBg: '#ffffff', icon: './static/images/bookmarks/gitlab.svg', category: 'technology' },
  { title: 'Cloudflare', url: 'https://www.cloudflare.com/', background: '#F38020', iconBg: '#ffffff', icon: './static/images/bookmarks/cloudflare.svg', category: 'technology' },
  { title: 'Docker Hub', url: 'https://hub.docker.com/', background: '#2496ED', iconBg: '#ffffff', icon: './static/images/bookmarks/docker.svg', category: 'technology' },
  { title: '脚本猫', url: 'https://scriptcat.org/zh-CN/search', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/scriptcat.png', category: 'technology' },

  // Search & Apps
  { title: '百度', url: 'https://www.baidu.com', background: '#2932E1', iconBg: '#ffffff', icon: './static/images/bookmarks/baidu.svg', category: 'search_apps' },
  { title: 'Google', url: 'https://www.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google.svg', category: 'search_apps' },
  { title: 'App Store', url: 'https://apps.apple.com/cn/iphone/today', background: '#2072F3', iconBg: '#2072f3', icon: './static/images/bookmarks/app-store.svg', category: 'search_apps' },
  { title: 'Google Play', url: 'https://play.google.com/store', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-play.svg', category: 'search_apps' },
];

export const BOOKMARK_RANDOM_COLORS = [
  '#FFC312', '#C4E538', '#12CBC4', '#FDA7DF', '#ED4C67', '#F79F1F',
  '#A3CB38', '#1289A7', '#D980FA', '#B53471', '#EE5A24', '#009432',
  '#0652DD', '#9980FA', '#833471', '#EA2027', '#006266', '#1B1464',
  '#5758BB', '#6F1E51', '#EF5777', '#575FCF', '#4BCFFA', '#34E7E4',
  '#0BE881', '#F53B57', '#3C40C6', '#0FBCF9', '#00D8D6', '#05C46B',
  '#FFC048', '#FFDD59', '#FF5E57', '#D2DAE2', '#485460', '#FFA801',
  '#FFD32A', '#FF3F34', '#808E9B', '#1E272E',
];

export function getRandomBookmarkColor(): string {
  return BOOKMARK_RANDOM_COLORS[Math.floor(Math.random() * BOOKMARK_RANDOM_COLORS.length)];
}

// Exact 8 habit colors from reference (gs)
export const HABIT_COLORS = [
  '#FF9500',
  '#FF3B30',
  '#32ADE6',
  '#34C759',
  '#007AFF',
  '#8E8E93',
  '#FF2D55',
  '#AF52DE',
];

// Exact 63 habit icons from reference (vs)
export const HABIT_ICONS: string[] = Array.from(
  { length: 63 },
  (_, idx) => `./static/images/habit-icons/${idx + 1}.png`
);

// Exact 11 font color swatches from reference General / ScreenSaver settings
export const FONT_COLOR_SWATCHES = [
  '#2E2E2E',
  '#FFFFFF',
  '#EE4444',
  '#F87315',
  '#F9CC15',
  '#4BDF7F',
  '#2DD4C0',
  '#3C82F5',
  '#6365EF',
  '#EC4899',
  '#F4405F',
];
