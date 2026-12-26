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
  | 'popular'
  | 'social'
  | 'lifestyle'
  | 'travel'
  | 'finance'
  | 'news'
  | 'entertainment'
  | 'shopping'
  | 'productivity'
  | 'graphic'
  | 'technology';

export interface PresetSite {
  title: string;
  url: string;
  background: string;
  iconBg?: string;
  icon?: string;
  category: PresetSiteCategoryId;
}

// Exact 11 Tabrr bookmark categories & their static SVG icons
export const PRESET_SITE_CATEGORIES: {
  id: PresetSiteCategoryId;
  labelZh: string;
  labelEn: string;
  icon: string;
}[] = [
  { id: 'popular', labelZh: '热门', labelEn: 'Popular', icon: './static/svg/popular.svg' },
  { id: 'social', labelZh: '社交', labelEn: 'Social', icon: './static/svg/social.svg' },
  { id: 'lifestyle', labelZh: '生活', labelEn: 'Lifestyle', icon: './static/svg/lifestyle.svg' },
  { id: 'travel', labelZh: '出行', labelEn: 'Travel', icon: './static/svg/travel.svg' },
  { id: 'finance', labelZh: '金融', labelEn: 'Finance', icon: './static/svg/bank.svg' },
  { id: 'news', labelZh: '新闻与博客', labelEn: 'News & Blogs', icon: './static/svg/news.svg' },
  { id: 'entertainment', labelZh: '娱乐', labelEn: 'Entertainment', icon: './static/svg/entertainment.svg' },
  { id: 'shopping', labelZh: '购物', labelEn: 'Shopping', icon: './static/svg/shopping-cart.svg' },
  { id: 'productivity', labelZh: '效率', labelEn: 'Productivity', icon: './static/svg/rocket-lunch.svg' },
  { id: 'graphic', labelZh: '设计', labelEn: 'Graphic', icon: './static/svg/palette.svg' },
  { id: 'technology', labelZh: '科技', labelEn: 'Technology', icon: './static/svg/monitor-02.svg' },
];

export const PRESET_SITES: PresetSite[] = [
  // Popular
  { title: '百度', url: 'https://www.baidu.com', background: '#2932E1', iconBg: '#ffffff', icon: './static/images/bookmarks/baidu.svg', category: 'popular' },
  { title: '哔哩哔哩', url: 'https://www.bilibili.com', background: '#FB7299', iconBg: '#f4518c', icon: './static/images/bookmarks/bilibili.svg', category: 'popular' },
  { title: '知乎', url: 'https://www.zhihu.com', background: '#0066FF', iconBg: '#0066ff', icon: './static/images/bookmarks/zhihu.svg', category: 'popular' },
  { title: '微信网页版', url: 'https://wx.qq.com', background: '#07C160', iconBg: '#ffffff', category: 'popular' },
  { title: '豆瓣', url: 'https://www.douban.com', background: '#007722', iconBg: '#00b51d', icon: './static/images/bookmarks/douban.svg', category: 'popular' },
  { title: '微博', url: 'https://weibo.com', background: '#E6162D', iconBg: '#ffffff', icon: './static/images/bookmarks/weibo.svg', category: 'popular' },
  { title: 'Google', url: 'https://www.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google.svg', category: 'popular' },
  { title: 'App Store', url: 'https://www.apple.com.cn/app-store/', background: '#2072F3', iconBg: '#2072f3', icon: './static/images/bookmarks/app-store.svg', category: 'popular' },
  { title: 'Gmail', url: 'https://mail.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/gmail.svg', category: 'popular' },
  { title: 'YouTube', url: 'https://www.youtube.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/youtube.svg', category: 'popular' },
  { title: 'Wikipedia', url: 'https://www.wikipedia.org', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/wikipedia.svg', category: 'popular' },
  { title: 'PayPal', url: 'https://www.paypal.com', background: '#1B1464', iconBg: '#179bd7', icon: 'https://tiles.tabrr.com/images/c9445e2811dd758caaa0185c9a11169f.png', category: 'popular' },
  { title: 'Instagram', url: 'https://www.instagram.com', background: '#FFDD59', iconBg: '#000000', icon: 'https://tiles.tabrr.com/images/6e8afbac865ca8ca36c339ce6a4f93e7.png', category: 'popular' },

  // Social
  { title: '小红书', url: 'https://www.xiaohongshu.com', background: '#FF2442', iconBg: '#ff2442', icon: './static/images/bookmarks/xiaohongshu.png', category: 'social' },
  { title: '微博', url: 'https://weibo.com', background: '#E6162D', iconBg: '#ffffff', icon: './static/images/bookmarks/weibo.svg', category: 'social' },
  { title: '豆瓣', url: 'https://www.douban.com', background: '#007722', iconBg: '#00b51d', icon: './static/images/bookmarks/douban.svg', category: 'social' },
  { title: '贴吧', url: 'https://tieba.baidu.com', background: '#3385FF', iconBg: '#ffffff', icon: './static/images/bookmarks/tieba.svg', category: 'social' },
  { title: '即刻', url: 'https://web.okjike.com', background: '#FFE411', iconBg: '#ffe411', icon: './static/images/bookmarks/jike.svg', category: 'social' },
  { title: 'QQ 邮箱', url: 'https://mail.qq.com', background: '#12B7F5', iconBg: '#12b7f5', icon: './static/images/bookmarks/qqmail.svg', category: 'social' },
  { title: 'Twitter', url: 'https://twitter.com', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/x.webp', category: 'social' },
  { title: 'Discord', url: 'https://discord.com', background: '#5758BB', iconBg: '#5865f2', icon: './static/images/bookmarks/discord.svg', category: 'social' },
  { title: 'Linkedin', url: 'https://www.linkedin.com', background: '#4BCFFA', iconBg: '#0068a7', icon: 'https://tiles.tabrr.com/images/1d137c1aa8fbbfa58ab969528bb4b0a1.png', category: 'social' },
  { title: 'Reddit', url: 'https://www.reddit.com', background: '#FF4500', iconBg: '#ffffff', icon: './static/images/bookmarks/reddit.svg', category: 'social' },
  { title: 'TikTok', url: 'https://www.tiktok.com', background: '#9980FA', iconBg: '#000000', icon: 'https://tiles.tabrr.com/images/1d4bd4eb3d2857b48b89e250fb5f0bf7.png', category: 'social' },
  { title: 'Snapchat', url: 'https://www.snapchat.com', background: '#FFA801', iconBg: '#fffc00', icon: 'https://tiles.tabrr.com/images/b8466338900baac4ea38708c2c2e67f4.png', category: 'social' },

  // Lifestyle
  { title: '下厨房', url: 'https://www.xiachufang.com', background: '#DD3915', iconBg: '#ffffff', icon: './static/images/bookmarks/xiachufang.png', category: 'lifestyle' },
  { title: '大众点评', url: 'https://www.dianping.com', background: '#FF6633', iconBg: '#ff6633', icon: './static/images/bookmarks/dianping.png', category: 'lifestyle' },
  { title: '贝壳找房', url: 'https://www.ke.com', background: '#3072F6', iconBg: '#ffffff', category: 'lifestyle' },
  { title: 'Google Photos', url: 'https://photos.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-photos.svg', category: 'lifestyle' },
  { title: 'Pinterest', url: 'https://www.pinterest.com', background: '#5758BB', iconBg: '#bb0018', icon: 'https://tiles.tabrr.com/images/ff5d8fe60cb261a25eb759a3a8a922d3.png', category: 'lifestyle' },
  { title: 'Yummly', url: 'https://www.yummly.com', background: '#FF5E57', iconBg: '#e16120', category: 'lifestyle' },
  { title: 'Tinder', url: 'https://tinder.com', background: '#FF5E57', iconBg: '#fd4f67', icon: 'https://tiles.tabrr.com/images/0a70829b12a4abaa9c7c52b94528c069.png', category: 'lifestyle' },
  { title: 'IKEA', url: 'https://www.ikea.com', background: '#1289A7', iconBg: '#00aeef', icon: 'https://tiles.tabrr.com/images/11131dea8e42b0a0e87f1e873bddb048.png', category: 'lifestyle' },

  // Travel
  { title: '高德地图', url: 'https://www.amap.com', background: '#0091FF', iconBg: '#ffffff', icon: './static/images/bookmarks/amap.png', category: 'travel' },
  { title: '百度地图', url: 'https://map.baidu.com', background: '#3385FF', iconBg: '#ffffff', icon: './static/images/bookmarks/baidumap.png', category: 'travel' },
  { title: '谷歌地球', url: 'https://earth.google.com', background: '#4285F4', iconBg: '#ffffff', icon: './static/images/bookmarks/google-earth.svg', category: 'travel' },
  { title: 'Google 地图', url: 'https://maps.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-maps.png', category: 'travel' },
  { title: '携程', url: 'https://www.ctrip.com', background: '#0086F6', iconBg: '#0086f6', icon: './static/images/bookmarks/ctrip.png', category: 'travel' },
  { title: '12306', url: 'https://www.12306.cn', background: '#3B99FC', iconBg: '#00a8f3', icon: './static/images/bookmarks/12306.png', category: 'travel' },
  { title: '飞猪', url: 'https://www.fliggy.com', background: '#FFC900', iconBg: '#ffffff', icon: './static/images/bookmarks/fliggy.png', category: 'travel' },
  { title: '去哪儿', url: 'https://www.qunar.com', background: '#00BCD4', iconBg: '#00bcd4', icon: './static/images/bookmarks/qunar.png', category: 'travel' },
  { title: 'Airbnb', url: 'https://www.airbnb.com', background: '#FF385C', iconBg: '#ff5a5f', category: 'travel' },
  { title: 'Booking', url: 'https://www.booking.com', background: '#003580', iconBg: '#003580', category: 'travel' },
  { title: 'TripAdvisor', url: 'https://www.tripadvisor.com', background: '#00AF86', iconBg: '#00af87', category: 'travel' },
  { title: 'Skyscanner', url: 'https://www.skyscanner.net', background: '#0770E3', iconBg: '#0770e3', category: 'travel' },
  { title: 'Expedia', url: 'https://www.expedia.com', background: '#FFCC00', iconBg: '#00355f', category: 'travel' },
  { title: 'Agoda', url: 'https://www.agoda.com', background: '#FFFFFF', iconBg: '#ffffff', category: 'travel' },

  // Finance
  { title: '东方财富', url: 'https://www.eastmoney.com', background: '#E63946', iconBg: '#ffffff', category: 'finance' },
  { title: '雪球', url: 'https://xueqiu.com', background: '#1478F0', iconBg: '#ffffff', category: 'finance' },
  { title: '同花顺', url: 'https://www.10jqka.com.cn', background: '#E52329', iconBg: '#ffffff', category: 'finance' },
  { title: 'PayPal', url: 'https://www.paypal.com', background: '#1B1464', iconBg: '#179bd7', icon: 'https://tiles.tabrr.com/images/c9445e2811dd758caaa0185c9a11169f.png', category: 'finance' },
  { title: 'Yahoo Finance', url: 'https://finance.yahoo.com', background: '#5758BB', iconBg: '#6001d2', category: 'finance' },
  { title: 'Bloomberg', url: 'https://www.bloomberg.com', background: '#1E272E', iconBg: '#000000', category: 'finance' },
  { title: 'CoinMarketCap', url: 'https://coinmarketcap.com', background: '#0652DD', iconBg: '#3861fb', category: 'finance' },

  // News & Blogs
  { title: '澎湃新闻', url: 'https://www.thepaper.cn', background: '#00A5E3', iconBg: '#ffffff', category: 'news' },
  { title: '少数派', url: 'https://sspai.com', background: '#D7191A', iconBg: '#ffffff', category: 'news' },
  { title: '36氪', url: 'https://36kr.com', background: '#1F63FF', iconBg: '#ffffff', category: 'news' },
  { title: '虎嗅', url: 'https://www.huxiu.com', background: '#222222', iconBg: '#ffffff', category: 'news' },
  { title: 'IT之家', url: 'https://www.ithome.com', background: '#D22222', iconBg: '#ffffff', icon: './static/images/bookmarks/ithome.png', category: 'news' },
  { title: 'Financial Times', url: 'https://www.ft.com', background: '#FFF1E5', iconBg: '#fff1e5', category: 'news' },
  { title: 'Medium', url: 'https://www.medium.com', background: '#A3CB38', iconBg: '#000000', icon: 'https://tiles.tabrr.com/images/07585d4a3e9ab96ca54813e2affe1f2b.png', category: 'news' },
  { title: 'Mashable', url: 'https://www.mashable.com', background: '#0BE881', iconBg: '#00aeef', icon: 'https://tiles.tabrr.com/images/9b52190db2c7f156d07ad19b9b2abf4d.png', category: 'news' },
  { title: 'TechCrunch', url: 'https://www.techcrunch.com', background: '#1B1464', iconBg: '#099e00', icon: 'https://tiles.tabrr.com/images/4fb9f99f471225100f8049158897e0a5.png', category: 'news' },
  { title: 'CNET', url: 'https://www.cnet.com', background: '#0652DD', iconBg: '#cc0000', icon: 'https://tiles.tabrr.com/images/4a83d43e43f961bc533c6ab3202cb9d9.png', category: 'news' },
  { title: 'Quora', url: 'https://www.quora.com', background: '#485460', iconBg: '#b92927', icon: 'https://tiles.tabrr.com/images/8f1e898d87b1a870c49f7b3f288d4ff3.png', category: 'news' },

  // Entertainment
  { title: '哔哩哔哩', url: 'https://www.bilibili.com', background: '#FB7299', iconBg: '#f4518c', icon: './static/images/bookmarks/bilibili.svg', category: 'entertainment' },
  { title: '抖音', url: 'https://www.douyin.com', background: '#161823', iconBg: '#111111', icon: './static/images/bookmarks/douyin.webp', category: 'entertainment' },
  { title: '快手', url: 'https://www.kuaishou.com', background: '#FF6734', iconBg: '#ff6734', icon: './static/images/bookmarks/kuaishou.svg', category: 'entertainment' },
  { title: '爱奇艺', url: 'https://www.iqiyi.com', background: '#00BE06', iconBg: '#42bc56', icon: './static/images/bookmarks/iqiyi.webp', category: 'entertainment' },
  { title: '腾讯视频', url: 'https://v.qq.com', background: '#FF6E00', iconBg: '#ffffff', icon: './static/images/bookmarks/vqq.webp', category: 'entertainment' },
  { title: '网易云音乐', url: 'https://music.163.com', background: '#C20C0C', iconBg: '#e60026', icon: './static/images/bookmarks/music163.svg', category: 'entertainment' },
  { title: 'QQ 音乐', url: 'https://y.qq.com', background: '#31C27C', iconBg: '#ffffff', icon: './static/images/bookmarks/qqmusic.png', category: 'entertainment' },
  { title: '酷狗音乐', url: 'https://www.kugou.com', background: '#0091FF', iconBg: '#0091ff', icon: './static/images/bookmarks/kugou.png', category: 'entertainment' },
  { title: 'YouTube Music', url: 'https://music.youtube.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/youtube-music.svg', category: 'entertainment' },
  { title: '汽水音乐', url: 'https://music.douyin.com', background: '#161823', iconBg: '#000000', icon: './static/images/bookmarks/qishui.svg', category: 'entertainment' },
  { title: '斗鱼', url: 'https://www.douyu.com', background: '#FF5D23', iconBg: '#ff5d23', icon: './static/images/bookmarks/douyu.png', category: 'entertainment' },
  { title: '虎牙', url: 'https://www.huya.com', background: '#FF9600', iconBg: '#ffffff', icon: './static/images/bookmarks/huya.png', category: 'entertainment' },
  { title: 'Netflix', url: 'https://www.netflix.com', background: '#141414', iconBg: '#141414', icon: './static/images/bookmarks/netflix.svg', category: 'entertainment' },
  { title: 'Spotify', url: 'https://open.spotify.com', background: '#121212', iconBg: '#121212', icon: './static/images/bookmarks/spotify.svg', category: 'entertainment' },
  { title: 'Twitch', url: 'https://www.twitch.tv', background: '#1E272E', iconBg: '#333333', icon: 'https://tiles.tabrr.com/images/b52ec4d35f1446978008da04b0f9218b.png', category: 'entertainment' },
  { title: 'Steam', url: 'https://www.steampowered.com', background: '#A3CB38', iconBg: '#171a21', icon: 'https://tiles.tabrr.com/images/672f454515b74192d65a4688f3edd0e7.png', category: 'entertainment' },
  { title: 'IMDb', url: 'https://www.imdb.com', background: '#FDA7DF', iconBg: '#f5c517', icon: 'https://tiles.tabrr.com/images/190e54b3f58ad1f7a178b23435006d8f.png', category: 'entertainment' },
  { title: 'SoundCloud', url: 'https://www.soundcloud.com', background: '#FFC312', iconBg: '#ff5300', icon: 'https://tiles.tabrr.com/images/d39eedf22cd822e5b7eea1de1a462733.png', category: 'entertainment' },
  { title: 'Vimeo', url: 'https://www.vimeo.com', background: '#006266', iconBg: '#0facf1', icon: 'https://tiles.tabrr.com/images/4d8899ca33378e3c7bcf9cb0ef0055e1.png', category: 'entertainment' },
  { title: 'Apple Music', url: 'https://music.apple.com', background: '#FA233B', iconBg: '#fa233b', icon: './static/images/bookmarks/apple-music.svg', category: 'entertainment' },
  { title: 'Apple TV', url: 'https://tv.apple.com', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/apple-tv.svg', category: 'entertainment' },
  { title: 'Apple 播客', url: 'https://podcasts.apple.com', background: '#9933CC', iconBg: '#9933cc', icon: './static/images/bookmarks/apple-podcasts.svg', category: 'entertainment' },
  { title: 'Shazam', url: 'https://www.shazam.com', background: '#0088FF', iconBg: '#0088ff', icon: './static/images/bookmarks/shazam.svg', category: 'entertainment' },
  { title: '9GAG', url: 'https://9gag.com', background: '#D980FA', iconBg: '#000000', icon: 'https://tiles.tabrr.com/images/185d5806cb27dfb55697411a86576dc4.png', category: 'entertainment' },

  // Shopping
  { title: '淘宝', url: 'https://www.taobao.com', background: '#FF5000', iconBg: '#ff5000', icon: './static/images/bookmarks/taobao.svg', category: 'shopping' },
  { title: '京东', url: 'https://www.jd.com', background: '#E1251B', iconBg: '#f53415', icon: './static/images/bookmarks/jd.svg', category: 'shopping' },
  { title: '天猫', url: 'https://www.tmall.com', background: '#FF0036', iconBg: '#ff0036', icon: './static/images/bookmarks/tmall.png', category: 'shopping' },
  { title: '拼多多', url: 'https://www.pinduoduo.com', background: '#E02E24', iconBg: '#e02e24', icon: './static/images/bookmarks/pinduoduo.png', category: 'shopping' },
  { title: '什么值得买', url: 'https://www.smzdm.com', background: '#F04848', iconBg: '#ffffff', icon: './static/images/bookmarks/smzdm.png', category: 'shopping' },
  { title: '小米有品', url: 'https://www.xiaomiyoupin.com', background: '#845F3F', iconBg: '#b8945c', icon: './static/images/bookmarks/xiaomiyoupin.png', category: 'shopping' },
  { title: '小米商城', url: 'https://www.mi.com/shop', background: '#FF6A00', iconBg: '#ff6a00', icon: './static/images/bookmarks/xiaomi.svg', category: 'shopping' },
  { title: 'Apple 官网', url: 'https://www.apple.com.cn', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/apple.svg', category: 'shopping' },
  { title: 'Amazon', url: 'https://www.amazon.com', background: '#232F3E', iconBg: '#232f3e', icon: './static/images/bookmarks/amazon.svg', category: 'shopping' },
  { title: 'AliExpress', url: 'https://www.aliexpress.com', background: '#FDA7DF', iconBg: '#e62a04', icon: 'https://tiles.tabrr.com/images/2c4837928061decc3f4f1717fe22262d.png', category: 'shopping' },
  { title: 'Walmart', url: 'https://www.walmart.com', background: '#808E9B', iconBg: '#007cc6', icon: 'https://tiles.tabrr.com/images/e6e811109240ac73fef71e503f6b3031.png', category: 'shopping' },
  { title: 'Best Buy', url: 'https://www.bestbuy.com', background: '#0045be', iconBg: '#0045be', icon: 'https://tiles.tabrr.com/images/3e0283bae5f6931dedc31ee4a81c15d9.png', category: 'shopping' },
  { title: 'Wish', url: 'https://www.wish.com', background: '#009432', iconBg: '#2fb7ec', icon: 'https://tiles.tabrr.com/images/213d31147e0815304a5484dd34af4ea0.png', category: 'shopping' },

  // Productivity
  { title: 'Qwen Studio', url: 'https://chat.qwen.ai/', background: '#082DFF', iconBg: '#082dff', icon: './static/images/bookmarks/qwen.svg', category: 'productivity' },
  { title: '千问', url: 'https://www.qianwen.com/', background: '#082DFF', iconBg: '#082dff', icon: './static/images/bookmarks/qwen.svg', category: 'productivity' },
  { title: 'Kimi', url: 'https://www.kimi.com/', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/kimi.svg', category: 'productivity' },
  { title: 'DeepSeek', url: 'https://chat.deepseek.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/deepseek.svg', category: 'productivity' },
  { title: '小米MiMo', url: 'https://mimo.mi.com/', background: '#FF6A00', iconBg: '#ff6a00', icon: './static/images/bookmarks/xiaomi.svg', category: 'productivity' },
  { title: 'Google AI Studio', url: 'https://aistudio.google.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-ai-studio.svg', category: 'productivity' },
  { title: 'Gemini', url: 'https://gemini.google.com', background: '#4285F4', iconBg: '#ffffff', icon: './static/images/bookmarks/gemini.webp', category: 'productivity' },
  { title: 'NotebookLM', url: 'https://notebooklm.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/notebooklm.svg', category: 'productivity' },
  { title: 'Grok', url: 'https://grok.com/', background: '#000000', iconBg: '#000000', icon: './static/images/bookmarks/grok.svg', category: 'productivity' },
  { title: '豆包', url: 'https://www.doubao.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/doubao.svg', category: 'productivity' },
  { title: 'MiniMax', url: 'https://code.minimax.cn/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/minimax.svg', category: 'productivity' },
  { title: 'MiniMax Agent', url: 'https://agent.minimax.io/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/minimax.svg', category: 'productivity' },
  { title: '海螺视频', url: 'https://hailuoai.com/', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/hailuo.svg', category: 'productivity' },
  { title: '语雀', url: 'https://www.yuque.com', background: '#25B864', iconBg: '#07b26a', icon: './static/images/bookmarks/yuque.svg', category: 'productivity' },
  { title: '腾讯文档', url: 'https://docs.qq.com', background: '#1E6FFF', iconBg: '#ffffff', category: 'productivity' },
  { title: '金山文档', url: 'https://www.kdocs.cn', background: '#417FF9', iconBg: '#ffffff', category: 'productivity' },
  { title: '百度网盘', url: 'https://pan.baidu.com', background: '#06A7FF', iconBg: '#ffffff', category: 'productivity' },
  { title: '阿里云盘', url: 'https://www.alipan.com', background: '#637DFF', iconBg: '#637dff', icon: './static/images/bookmarks/alipan.png', category: 'productivity' },
  { title: '网易邮箱', url: 'https://mail.163.com', background: '#D43C33', iconBg: '#ffffff', category: 'productivity' },
  { title: 'Notion', url: 'https://www.notion.so', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/notion.svg', category: 'productivity' },
  { title: 'Google Drive', url: 'https://drive.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-drive.svg', category: 'productivity' },
  { title: 'iCloud', url: 'https://www.icloud.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/icloud.svg', category: 'productivity' },
  { title: 'Google 翻译', url: 'https://translate.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-translate.svg', category: 'productivity' },
  { title: 'Google 日历', url: 'https://calendar.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-calendar.svg', category: 'productivity' },
  { title: 'Google Docs', url: 'https://docs.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-docs.svg', category: 'productivity' },
  { title: 'Google Sheets', url: 'https://sheets.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-sheets.svg', category: 'productivity' },
  { title: 'Google Slides', url: 'https://slides.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-slides.svg', category: 'productivity' },
  { title: 'Google Keep', url: 'https://keep.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-keep.svg', category: 'productivity' },
  { title: '多邻国', url: 'https://www.duolingo.cn', background: '#50C800', iconBg: '#50c800', icon: './static/images/bookmarks/duolingo.svg', category: 'productivity' },
  { title: 'Duolingo', url: 'https://www.duolingo.com', background: '#50C800', iconBg: '#50c800', icon: './static/images/bookmarks/duolingo.svg', category: 'productivity' },
  { title: 'Trello', url: 'https://trello.com', background: '#0079BF', iconBg: '#0079bf', category: 'productivity' },
  { title: 'LastPass', url: 'https://www.lastpass.com', background: '#D32D27', iconBg: '#d32d27', category: 'productivity' },

  // Graphic
  { title: '花瓣网', url: 'https://huaban.com', background: '#F04E51', iconBg: '#f04e51', icon: './static/images/bookmarks/huaban.png', category: 'graphic' },
  { title: '站酷', url: 'https://www.zcool.com.cn', background: '#FFE300', iconBg: '#ffffff', icon: './static/images/bookmarks/zcool.png', category: 'graphic' },
  { title: '即时设计', url: 'https://js.design', background: '#FF5252', iconBg: '#ffffff', category: 'graphic' },
  { title: '蓝湖', url: 'https://lanhuapp.com', background: '#2878FF', iconBg: '#ffffff', category: 'graphic' },
  { title: 'iconfont', url: 'https://www.iconfont.cn', background: '#9B51E0', iconBg: '#ffffff', category: 'graphic' },
  { title: 'Dribbble', url: 'https://dribbble.com', background: '#34E7E4', iconBg: '#ea4a87', icon: 'https://tiles.tabrr.com/images/eb1f3ef8fa15baa3e7b22c3faf8cbd28.png', category: 'graphic' },
  { title: 'Figma', url: 'https://www.figma.com', background: '#1E1E1E', iconBg: '#1e1e1e', icon: './static/images/bookmarks/figma.svg', category: 'graphic' },
  { title: 'Behance', url: 'https://www.behance.net', background: '#0652DD', iconBg: '#1769ff', category: 'graphic' },
  { title: 'Unsplash', url: 'https://unsplash.com', background: '#1E272E', iconBg: '#000000', category: 'graphic' },

  // Technology
  { title: '掘金', url: 'https://juejin.cn', background: '#1E80FF', iconBg: '#1e80ff', icon: './static/images/bookmarks/juejin.svg', category: 'technology' },
  { title: 'CSDN', url: 'https://www.csdn.net', background: '#FC5531', iconBg: '#ffffff', category: 'technology' },
  { title: 'Gitee', url: 'https://gitee.com', background: '#C71D23', iconBg: '#c71d23', icon: './static/images/bookmarks/gitee.svg', category: 'technology' },
  { title: 'V2EX', url: 'https://www.v2ex.com', background: '#333344', iconBg: '#ffffff', category: 'technology' },
  { title: '博客园', url: 'https://www.cnblogs.com', background: '#2E7ACC', iconBg: '#ffffff', category: 'technology' },
  { title: '思否', url: 'https://segmentfault.com', background: '#00965E', iconBg: '#ffffff', category: 'technology' },
  { title: 'GitHub', url: 'https://github.com', background: '#202429', iconBg: '#040000', icon: './static/images/bookmarks/github.webp', category: 'technology' },
  { title: 'Apple 开发者', url: 'https://developer.apple.com', background: '#1578E4', iconBg: '#1578e4', icon: './static/images/bookmarks/apple-developer.svg', category: 'technology' },
  { title: 'Google Colab', url: 'https://colab.research.google.com', background: '#FFFFFF', iconBg: '#ffffff', icon: './static/images/bookmarks/google-colab.svg', category: 'technology' },
  { title: 'Stack Overflow', url: 'https://stackoverflow.com', background: '#F97F51', iconBg: '#f48024', category: 'technology' },
  { title: 'Product Hunt', url: 'https://www.producthunt.com', background: '#DA552F', iconBg: '#da552f', category: 'technology' },
  { title: 'Hacker News', url: 'https://news.ycombinator.com', background: '#FF6600', iconBg: '#ff6600', category: 'technology' },
];

// Exact 36-color random bookmark background palette from Tabrr wn()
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
  '#E88358',
  '#E75757',
  '#0ABDE3',
  '#10AC84',
  '#2E86DE',
  '#8395A7',
  '#EB3FFF',
  '#633FFF',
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
