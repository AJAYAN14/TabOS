import type { DockItem, NoteItem, Screen } from '../types';

// Exact 1:1 default screens, dock items, and notes extracted from Tabrr v1.1.8
export const DEFAULT_SCREENS: Screen[] = [
  {
    "id": "xgE8NkuvCsCV1F",
    "name": "Screen 1",
    "layout": [
      {
        "id": "8U9Rj7B41sCv1f",
        "position": {
          "h": 1,
          "w": 2,
          "x": 0,
          "y": 0
        },
        "data": {
          "type": "search",
          "searchEngine": "bing",
          "searchCategory": "web"
        }
      },
      {
        "id": "5f6fT3cGx7MsD8",
        "position": {
          "h": 1,
          "w": 1,
          "x": 5,
          "y": 1
        },
        "data": {
          "type": "clock",
          "viewType": "analog"
        }
      },
      {
        "id": "26t57T0jT7mtE5",
        "position": {
          "h": 2,
          "w": 2,
          "x": 2,
          "y": 0
        },
        "data": {
          "type": "image",
          "sourceType": "preset",
          "presetId": "4.svg",
          "change": "static"
        }
      },
      {
        "id": "YePSqRrk67n6Pb",
        "position": {
          "h": 1,
          "w": 1,
          "x": 4,
          "y": 1
        },
        "data": {
          "type": "notepad",
          "viewType": "open"
        }
      },
      {
        "id": "aD601t5Uk7nvqQ",
        "position": {
          "h": 1,
          "w": 1,
          "x": 1,
          "y": 1
        },
        "data": {
          "type": "bookmark",
          "title": "Instagram",
          "url": "https://www.instagram.com",
          "background": "#FFDD59",
          "iconBg": "#000000",
          "icon": "https://tiles.tabrr.com/images/6e8afbac865ca8ca36c339ce6a4f93e7.png",
          "previewType": "icon",
          "description": "Share photos, videos & messages with friends & family."
        }
      },
      {
        "id": "XxH6XwRhM7O3ig",
        "position": {
          "h": 1,
          "w": 1,
          "x": 0,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "Steam",
          "url": "https://www.steampowered.com",
          "background": "#A3CB38",
          "iconBg": "#171a21",
          "icon": "https://tiles.tabrr.com/images/672f454515b74192d65a4688f3edd0e7.png",
          "previewType": "icon",
          "description": "At Valve we make games, Steam, and hardware."
        }
      },
      {
        "id": "47jj4pe047O99g",
        "position": {
          "h": 1,
          "w": 1,
          "x": 1,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "IMDb",
          "url": "https://www.imdb.com",
          "background": "#FDA7DF",
          "iconBg": "#f5c517",
          "icon": "https://tiles.tabrr.com/images/190e54b3f58ad1f7a178b23435006d8f.png",
          "previewType": "icon",
          "description": "The world's most popular and authoritative source for movie, TV and celebrity content."
        }
      },
      {
        "id": "ttgo41QJI7oE7I",
        "position": {
          "h": 1,
          "w": 1,
          "x": 2,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "PayPal",
          "url": "https://www.paypal.com",
          "background": "#1B1464",
          "iconBg": "#179bd7",
          "icon": "https://tiles.tabrr.com/images/c9445e2811dd758caaa0185c9a11169f.png",
          "previewType": "icon",
          "description": "The faster, safer way to send money, make an online payment, receive money or set up a merchant account."
        }
      },
      {
        "id": "WdNh3U0827OH5M",
        "position": {
          "h": 1,
          "w": 1,
          "x": 3,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "CNET",
          "url": "https://www.cnet.com",
          "background": "#0652DD",
          "iconBg": "#cc0000",
          "icon": "https://tiles.tabrr.com/images/4a83d43e43f961bc533c6ab3202cb9d9.png",
          "previewType": "icon",
          "description": "The world's leader in tech product reviews, news, prices, videos, forums, how-tos and more."
        }
      },
      {
        "id": "UaB8O4kgs7ooAC",
        "position": {
          "h": 1,
          "w": 1,
          "x": 4,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "Vimeo",
          "url": "https://www.vimeo.com",
          "background": "#006266",
          "iconBg": "#0facf1",
          "icon": "https://tiles.tabrr.com/images/4d8899ca33378e3c7bcf9cb0ef0055e1.png",
          "previewType": "icon",
          "description": "Join the web’s most supportive community of creators."
        }
      },
      {
        "id": "kKz0uGvTL7OQ7X",
        "position": {
          "h": 1,
          "w": 1,
          "x": 5,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "Linkedin",
          "url": "https://www.linkedin.com",
          "background": "#4BCFFA",
          "iconBg": "#0068a7",
          "icon": "https://tiles.tabrr.com/images/1d137c1aa8fbbfa58ab969528bb4b0a1.png",
          "previewType": "icon",
          "description": "Build and engage with your professional network."
        }
      },
      {
        "id": "zXk4V8Nz67X9tE",
        "position": {
          "h": 1,
          "w": 1,
          "x": 0,
          "y": 1
        },
        "data": {
          "type": "folder",
          "title": "Shopping",
          "items": [
            {
              "id": "GYEHtBhFF7x4DX",
              "data": {
                "type": "bookmark",
                "title": "ALiExpress",
                "url": "https://www.aliexpress.com",
                "background": "#FDA7DF",
                "iconBg": "#e62a04",
                "icon": "https://tiles.tabrr.com/images/2c4837928061decc3f4f1717fe22262d.png",
                "previewType": "icon",
                "description": "An online shopping website."
              }
            },
            {
              "id": "19yTHC30C7X0uj",
              "data": {
                "type": "bookmark",
                "title": "Walmart",
                "url": "https://www.walmart.com",
                "background": "#808E9B",
                "iconBg": "#007cc6",
                "icon": "https://tiles.tabrr.com/images/e6e811109240ac73fef71e503f6b3031.png",
                "previewType": "icon",
                "description": "Walmart Online Grocery"
              }
            },
            {
              "id": "l0my52TEq7wysV",
              "data": {
                "type": "bookmark",
                "title": "IKEA",
                "url": "https://www.ikea.com",
                "background": "#1289A7",
                "iconBg": "#00aeef",
                "icon": "https://tiles.tabrr.com/images/11131dea8e42b0a0e87f1e873bddb048.png",
                "previewType": "icon",
                "description": "Find your local IKEA website and more about the IKEA business idea."
              }
            },
            {
              "id": "AKYa4i01b7wvK1",
              "data": {
                "type": "bookmark",
                "title": "Shopify",
                "url": "https://www.shopify.com",
                "background": "#EF5777",
                "iconBg": "#fbf7ec",
                "icon": "https://tiles.tabrr.com/images/3a0bfa29d6b662dece72b509206b2693.png",
                "previewType": "icon",
                "description": "The best ecommerce platform that has everything you need to sell online, on social media, or in person."
              }
            },
            {
              "id": "57q2PS7lN7wuR5",
              "data": {
                "type": "bookmark",
                "title": "Flipkart",
                "url": "https://www.flipkart.com",
                "background": "#34E7E4",
                "iconBg": "#1f74ba",
                "icon": "https://tiles.tabrr.com/images/62f6ad5f4660ff344df316a76dd51754.png",
                "previewType": "icon",
                "description": "India's biggest online store."
              }
            },
            {
              "id": "kyLrf2a787WU6j",
              "data": {
                "type": "bookmark",
                "title": "Amazon",
                "url": "https://www.amazon.com",
                "background": "#0BE881",
                "iconBg": "#232f3e",
                "icon": "https://tiles.tabrr.com/images/ff4eab09a63efab55580278c02f84797.png",
                "previewType": "icon",
                "description": "Online shopping from the earth."
              }
            },
            {
              "id": "m29n56OU57wWNe",
              "data": {
                "type": "bookmark",
                "title": "BT",
                "url": "https://www.bt.com",
                "background": "#D2DAE2",
                "iconBg": "#5a19a3",
                "icon": "https://tiles.tabrr.com/images/0dc41eebc50f88b1cb8ffeadbadc9674.png",
                "previewType": "icon",
                "description": "Superfast fibre broadband, TV packages, BT Sport & mobile deals from BT."
              }
            },
            {
              "id": "K78Ttzf5C7wX7X",
              "data": {
                "type": "bookmark",
                "title": "Best Buy",
                "url": "https://www.bestbuy.com",
                "background": "#0FBCF9",
                "iconBg": "#0045be",
                "icon": "https://tiles.tabrr.com/images/3e0283bae5f6931dedc31ee4a81c15d9.png",
                "previewType": "icon",
                "description": "Electronics, computers, appliances, cell phones, video games & more new tech."
              }
            },
            {
              "id": "o7IVYPTXX7Wxto",
              "data": {
                "type": "bookmark",
                "title": "Wanelo",
                "url": "https://www.wanelo.co",
                "background": "#FFA801",
                "iconBg": "#ffffff",
                "icon": "https://tiles.tabrr.com/images/5fc004357eb9908816aae23553a1ebb2.png",
                "previewType": "icon",
                "description": "An online community for all of the world's shopping."
              }
            }
          ]
        }
      }
    ]
  },
  {
    "id": "6qjCX7zMX7P6lr",
    "name": "Screen 2",
    "layout": [
      {
        "id": "qQr2GJBt27P6Lr",
        "position": {
          "h": 1,
          "w": 1,
          "x": 0,
          "y": 0
        },
        "data": {
          "type": "bookmark",
          "title": "Apple Music",
          "url": "https://www.apple.com/music",
          "background": "#D2DAE2",
          "iconBg": "#ff2f56",
          "icon": "https://tiles.tabrr.com/images/8b42ea2c618fe8cd3691c12fce2732cd.png",
          "previewType": "icon",
          "description": "Stream 60 million songs, ad-free on Apple Music. Shop HomePod, AirPods, and headphones."
        }
      },
      {
        "id": "xS9kors7A7P913",
        "position": {
          "x": 3,
          "y": 0,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "TikTok",
          "url": "https://www.tiktok.com",
          "background": "#9980FA",
          "iconBg": "#000000",
          "icon": "https://tiles.tabrr.com/images/1d4bd4eb3d2857b48b89e250fb5f0bf7.png",
          "previewType": "icon",
          "description": "The destination for short-form mobile videos"
        }
      },
      {
        "id": "Uyx6oc6Bv7pK3H",
        "position": {
          "x": 2,
          "y": 0,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "Pinterest",
          "url": "https://www.pinterest.com",
          "background": "#5758BB",
          "iconBg": "#bb0018",
          "icon": "https://tiles.tabrr.com/images/ff5d8fe60cb261a25eb759a3a8a922d3.png",
          "previewType": "icon",
          "description": "Discover recipes, home ideas, style inspiration and other ideas to try."
        }
      },
      {
        "id": "f0d2Rcy3k7PmeS",
        "position": {
          "x": 4,
          "y": 0,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "Reddit",
          "url": "https://www.reddit.com",
          "background": "#C4E538",
          "iconBg": "#c5def7",
          "icon": "https://tiles.tabrr.com/images/273bb53caa02928bdbaf5b1d7ae946be.png",
          "previewType": "icon",
          "description": "A network of communities based on people's interests."
        }
      },
      {
        "id": "5nQ83e02A7POOH",
        "position": {
          "x": 1,
          "y": 0,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "GitHub",
          "url": "https://github.com",
          "background": "#FF5E57",
          "iconBg": "#202429",
          "icon": "https://tiles.tabrr.com/images/de6a9e1e1c67cb5764a349b2b0317f96.png",
          "previewType": "icon",
          "description": "The world’s largest community of developers to discover, share, and build better software."
        }
      },
      {
        "id": "Jcv2ZUlub7PU5z",
        "position": {
          "x": 5,
          "y": 0,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "TechCrunch",
          "url": "https://www.techcrunch.com",
          "background": "#1B1464",
          "iconBg": "#099e00",
          "icon": "https://tiles.tabrr.com/images/4fb9f99f471225100f8049158897e0a5.png",
          "previewType": "icon",
          "description": "Reporting on the business of technology, startups, venture capital funding, and Silicon Valley."
        }
      },
      {
        "id": "i4W8uj0l07pw7l",
        "position": {
          "h": 1,
          "w": 1,
          "x": 0,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "Tinder",
          "url": "https://tinder.com",
          "background": "#FF5E57",
          "iconBg": "#fd4f67",
          "icon": "https://tiles.tabrr.com/images/0a70829b12a4abaa9c7c52b94528c069.png",
          "previewType": "icon",
          "description": "Tinder is more than a dating app. It’s a cultural movement."
        }
      },
      {
        "id": "cManAtzJ67q0yx",
        "position": {
          "h": 1,
          "w": 1,
          "x": 2,
          "y": 1
        },
        "data": {
          "type": "bookmark",
          "title": "Mashable",
          "url": "https://www.mashable.com",
          "background": "#0BE881",
          "iconBg": "#00aeef",
          "icon": "https://tiles.tabrr.com/images/9b52190db2c7f156d07ad19b9b2abf4d.png",
          "previewType": "icon",
          "description": "Mashable is a global, multi-platform media and entertainment company."
        }
      },
      {
        "id": "9Iqe92fXr7q32K",
        "position": {
          "x": 1,
          "y": 1,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "Dribbble",
          "url": "https://dribbble.com",
          "background": "#34E7E4",
          "iconBg": "#ea4a87",
          "icon": "https://tiles.tabrr.com/images/eb1f3ef8fa15baa3e7b22c3faf8cbd28.png",
          "previewType": "icon",
          "description": "Discover the world’s top designers & creatives"
        }
      },
      {
        "id": "HImFJPEq07q5Lr",
        "position": {
          "x": 3,
          "y": 1,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "Quora",
          "url": "https://www.quora.com",
          "background": "#485460",
          "iconBg": "#b92927",
          "icon": "https://tiles.tabrr.com/images/8f1e898d87b1a870c49f7b3f288d4ff3.png",
          "previewType": "icon",
          "description": "A place to gain and share knowledge."
        }
      },
      {
        "id": "mxCjky16S7qbBy",
        "position": {
          "x": 4,
          "y": 1,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "PlayStation Store",
          "url": "https://store.playstation.com",
          "background": "#1289A7",
          "iconBg": "#e70012",
          "icon": "https://tiles.tabrr.com/images/19696f22b40dae6619ee5a98db57c28d.png",
          "previewType": "icon",
          "description": "The digital shop for PS4 games."
        }
      },
      {
        "id": "Tsc465z6m7QjZY",
        "position": {
          "x": 5,
          "y": 1,
          "w": 1,
          "h": 1
        },
        "data": {
          "type": "bookmark",
          "title": "9GAG",
          "url": "https://9gag.com",
          "background": "#D980FA",
          "iconBg": "#000000",
          "icon": "https://tiles.tabrr.com/images/185d5806cb27dfb55697411a86576dc4.png",
          "previewType": "icon",
          "description": "9GAG is your best source of FUN!"
        }
      },
      {
        "id": "kN5wPi4Ev7r1K6",
        "position": {
          "h": 1,
          "w": 1,
          "x": 1,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "Wish",
          "url": "https://www.wish.com",
          "background": "#009432",
          "iconBg": "#2fb7ec",
          "icon": "https://tiles.tabrr.com/images/213d31147e0815304a5484dd34af4ea0.png",
          "previewType": "icon",
          "description": "Shopping Made Fun"
        }
      },
      {
        "id": "41WO71ZX07R3ST",
        "position": {
          "h": 1,
          "w": 1,
          "x": 2,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "LastPass",
          "url": "https://www.lastpass.com",
          "background": "#FFDD59",
          "iconBg": "#d32c27",
          "icon": "https://tiles.tabrr.com/images/98c75195351f24fd84ed2ab400f0e674.png",
          "previewType": "icon",
          "description": "#1 Password Manager"
        }
      },
      {
        "id": "yEDHqvtF67rAZk",
        "position": {
          "h": 1,
          "w": 1,
          "x": 3,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "Chrome Web Store",
          "url": "https://chrome.google.com/webstore/category/extensions",
          "background": "#FFC048",
          "iconBg": "#ffffff",
          "icon": "https://tiles.tabrr.com/images/e3421703108c4547fcc3cf4871dc2044.png",
          "previewType": "icon",
          "description": "Add new features to Chrome by installing extensions"
        }
      },
      {
        "id": "WulWuOR867p4jp",
        "position": {
          "h": 1,
          "w": 1,
          "x": 0,
          "y": 1
        },
        "data": {
          "type": "bookmark",
          "title": "Coub",
          "url": "https://coub.com",
          "background": "#575FCF",
          "iconBg": "#0232fe",
          "icon": "https://tiles.tabrr.com/images/53b539ed424e6e3627f917402dff3b83.png",
          "previewType": "icon",
          "description": "The Biggest Video Meme Platform"
        }
      },
      {
        "id": "i6rME8yp17RDDF",
        "position": {
          "h": 1,
          "w": 1,
          "x": 4,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "Yummly",
          "url": "https://www.yummly.com",
          "background": "#EF5777",
          "iconBg": "#e16020",
          "icon": "https://tiles.tabrr.com/images/007f38619c7bb8a1b48614a1eb6de883.png",
          "previewType": "icon",
          "description": "The smart cooking sidekick."
        }
      },
      {
        "id": "WTN6Okdsl7RhzI",
        "position": {
          "h": 1,
          "w": 1,
          "x": 5,
          "y": 2
        },
        "data": {
          "type": "bookmark",
          "title": "Today",
          "url": "https://www.today.com",
          "background": "#D980FA",
          "iconBg": "#ff4f3c",
          "icon": "https://tiles.tabrr.com/images/267c6f2933fb768ba9c2eceda8285280.png",
          "previewType": "icon",
          "description": "Find the latest tips, advice, news stories and videos from the TODAY Show on NBC."
        }
      }
    ]
  }
];

export const DEFAULT_DOCK_ITEMS: DockItem[] = [
  {
    "id": "E837iWrSe7YMeX",
    "data": {
      "type": "folder",
      "title": "Travel",
      "items": [
        {
          "id": "RXYGyZH797yFB1",
          "data": {
            "type": "bookmark",
            "title": "Hotels",
            "url": "https://www.hotels.com",
            "background": "#9980FA",
            "iconBg": "#d32f2f",
            "icon": "https://tiles.tabrr.com/images/2be144429f5bd909902a2b2631f1f1ab.png",
            "previewType": "icon",
            "description": "Find cheap hotels and discounts when you book."
          }
        },
        {
          "id": "9sPvT14Xp7YJKh",
          "data": {
            "type": "bookmark",
            "title": "Cabify",
            "url": "https://www.cabify.com",
            "background": "#0FBCF9",
            "iconBg": "#7038ff",
            "icon": "https://tiles.tabrr.com/images/c5a5459ca1b033ecaba1d74618f4c8d2.png",
            "previewType": "icon",
            "description": "Safer, better quality and a city at your fingertips"
          }
        },
        {
          "id": "dypJn4ATG7yeg0",
          "data": {
            "type": "bookmark",
            "title": "Agoda",
            "url": "https://www.agoda.com",
            "background": "#34E7E4",
            "iconBg": "#ffffff",
            "icon": "https://tiles.tabrr.com/images/119547a29762912346d8bc7bd1dfa5e8.png",
            "previewType": "icon",
            "description": "Best price guarantee."
          }
        },
        {
          "id": "V6KA2qgRj7ycM7",
          "data": {
            "type": "bookmark",
            "title": "Skyscanner",
            "url": "https://www.skyscanner.net",
            "background": "#3C40C6",
            "iconBg": "#0770e3",
            "icon": "https://tiles.tabrr.com/images/e838097f72abc13a86c5f5fd2c6e1343.png",
            "previewType": "icon",
            "description": "We compare cheap flights, hotels and car hire from more providers than anyone else."
          }
        },
        {
          "id": "uxV6AAEaX7Yae4",
          "data": {
            "type": "bookmark",
            "title": "Trip",
            "url": "https://www.trip.com",
            "background": "#12CBC4",
            "iconBg": "#287dfa",
            "icon": "https://tiles.tabrr.com/images/bfbed3a4e9de684790e36c539251f3a4.png",
            "previewType": "icon",
            "description": "Travel Deals and Promotions"
          }
        },
        {
          "id": "U467oIORT7Y9MB",
          "data": {
            "type": "bookmark",
            "title": "TripAdvisor",
            "url": "https://www.tripadvisor.com",
            "background": "#D980FA",
            "iconBg": "#00af86",
            "icon": "https://tiles.tabrr.com/images/ed069d16233556328bdf884fa2530176.png",
            "previewType": "icon",
            "description": "World's largest travel platform."
          }
        },
        {
          "id": "WTATNEp7q7yat1",
          "data": {
            "type": "bookmark",
            "title": "trivago",
            "url": "https://www.trivago.com",
            "background": "#FFDD59",
            "iconBg": "#ffffff",
            "icon": "https://tiles.tabrr.com/images/c0172161cb749e49ed4c71c7f4d3f837.png",
            "previewType": "icon",
            "description": "Compare hotel prices and get great deals."
          }
        },
        {
          "id": "a61qrdyHM7Y99R",
          "data": {
            "type": "bookmark",
            "title": "Booking",
            "url": "https://www.booking.com",
            "background": "#3C40C6",
            "iconBg": "#002973",
            "icon": "https://tiles.tabrr.com/images/a299a5f96e4c3115d1002de3042b7315.png",
            "previewType": "icon",
            "description": "Big savings on hotels in 120,000 destinations worldwide."
          }
        },
        {
          "id": "3q721Z19e7YBk1",
          "data": {
            "type": "bookmark",
            "title": "Airbnb",
            "url": "https://www.airbnb.com",
            "background": "#D2DAE2",
            "iconBg": "#ff5a5e",
            "icon": "https://tiles.tabrr.com/images/217f87fdd73150437c86f5cdeb4fe112.png",
            "previewType": "icon",
            "description": "Unforgettable trips start with Airbnb."
          }
        },
        {
          "id": "glyUXD7nK7yC64",
          "data": {
            "type": "bookmark",
            "title": "Expedia",
            "url": "https://www.expedia.com",
            "background": "#575FCF",
            "iconBg": "#ffcc00",
            "icon": "https://tiles.tabrr.com/images/3f917822799ec67b0b2c321c43111186.png",
            "previewType": "icon",
            "description": "Plan your next trip with Expedia."
          }
        }
      ]
    }
  },
  {
    "id": "6YuiMoh9o7Ul2I",
    "data": {
      "type": "bookmark",
      "title": "Financial Times",
      "url": "https://www.ft.com",
      "background": "#485460",
      "iconBg": "#fdcfb1",
      "icon": "https://tiles.tabrr.com/images/d1beaeec7603e1b675ac09e4bc9f9500.png",
      "previewType": "icon",
      "description": "News, analysis and comment from the Financial Times, the world's leading global business publication"
    }
  },
  {
    "id": "Ys5X9nUSB7uVWu",
    "data": {
      "type": "bookmark",
      "title": "HBO",
      "url": "https://www.hbo.com",
      "background": "#485460",
      "iconBg": "#000000",
      "icon": "https://tiles.tabrr.com/images/994ce9f20bdb3cdf6d005af63ec8335e.png",
      "previewType": "icon",
      "description": "The official site for HBO."
    }
  },
  {
    "id": "Eake7BIR07UIIc",
    "data": {
      "type": "bookmark",
      "title": "The Telegraph",
      "url": "https://www.telegraph.co.uk",
      "background": "#0652DD",
      "iconBg": "#00c3a9",
      "icon": "https://tiles.tabrr.com/images/4747bcfe7587c4aad806b539b1ab920f.png",
      "previewType": "icon",
      "description": "Latest news, business, sport, comment, lifestyle and culture."
    }
  },
  {
    "id": "85ZKWmlQ07TLNP",
    "data": {
      "type": "bookmark",
      "title": "Discord",
      "url": "https://discordapp.com",
      "background": "#3C40C6",
      "iconBg": "#7189da",
      "icon": "https://tiles.tabrr.com/images/e8ba014125f6a5553fbae973834823d6.png",
      "previewType": "icon",
      "description": "Step up your game with a modern voice & text chat app."
    }
  },
  {
    "id": "gPc3GgQoC7t1Sv",
    "data": {
      "type": "bookmark",
      "title": "NETFLIX",
      "url": "https://www.netflix.com",
      "background": "#EF5777",
      "iconBg": "#000000",
      "icon": "https://tiles.tabrr.com/images/f2cb53dc8f8ea1b15f1fab3c9e0d8d71.png",
      "previewType": "icon",
      "description": "Watch TV Shows Online, Watch Movies Online"
    }
  },
  {
    "id": "1Gu73y0Oe7v4uS",
    "data": {
      "type": "bookmark",
      "title": "Twitter",
      "url": "https://twitter.com",
      "background": "#D980FA",
      "iconBg": "#000000",
      "icon": "https://tiles.tabrr.com/images/ff7dff20166b4adfcc23b34c58b554a2.png",
      "previewType": "icon",
      "description": "Get the full story with all the live commentary."
    }
  },
  {
    "id": "B7DE0Nav17V62X",
    "data": {
      "type": "bookmark",
      "title": "Snapchat",
      "url": "https://www.snapchat.com",
      "background": "#FFA801",
      "iconBg": "#fffc00",
      "icon": "https://tiles.tabrr.com/images/b8466338900baac4ea38708c2c2e67f4.png",
      "previewType": "icon",
      "description": "Let you easily talk with friends."
    }
  },
  {
    "id": "p49TFk8H57uzYo",
    "data": {
      "type": "bookmark",
      "title": "YouTube",
      "url": "https://www.youtube.com",
      "background": "#575FCF",
      "iconBg": "#d92529",
      "icon": "https://tiles.tabrr.com/images/3d868f26e7e2b68dba9e65542723195c.png",
      "previewType": "icon",
      "description": "Enjoy the videos and music you love."
    }
  },
  {
    "id": "1g0ilPRUM7UrHX",
    "data": {
      "type": "bookmark",
      "title": "Medium",
      "url": "https://www.medium.com",
      "background": "#A3CB38",
      "iconBg": "#000000",
      "icon": "https://tiles.tabrr.com/images/07585d4a3e9ab96ca54813e2affe1f2b.png",
      "previewType": "icon",
      "description": "Help you find compelling ideas, knowledge, and perspectives."
    }
  },
  {
    "id": "7368Li3zH7SZUQ",
    "data": {
      "type": "bookmark",
      "title": "SoundCloud",
      "url": "https://www.soundcloud.com",
      "background": "#FFC312",
      "iconBg": "#ff5300",
      "icon": "https://tiles.tabrr.com/images/d39eedf22cd822e5b7eea1de1a462733.png",
      "previewType": "icon",
      "description": "A music and podcast streaming platform."
    }
  },
  {
    "id": "1193iuyQm7TZ6m",
    "data": {
      "type": "bookmark",
      "title": "Twitch",
      "url": "https://www.twitch.tv",
      "background": "#1E272E",
      "iconBg": "#333333",
      "icon": "https://tiles.tabrr.com/images/b52ec4d35f1446978008da04b0f9218b.png",
      "previewType": "icon",
      "description": "The world's leading live streaming platform for gamers and the things we love."
    }
  },
  {
    "id": "sgtF5soub7T89G",
    "data": {
      "type": "bookmark",
      "title": "Gmail",
      "url": "https://mail.google.com",
      "background": "#F53B57",
      "iconBg": "#ffffff",
      "icon": "https://tiles.tabrr.com/images/cff9e11e03f9dc94ec43491552c805fd.png",
      "previewType": "icon",
      "description": "Gmail is email that's intuitive, efficient, and useful."
    }
  }
];

export const DEFAULT_NOTES: NoteItem[] = [];
