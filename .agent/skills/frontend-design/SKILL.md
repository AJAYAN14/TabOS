---
name: frontend-design
description: "生产级前端界面与组件设计。拒绝同质化平庸模板，生成兼具现代创意与工业级精细度的 Web UI 与交互组件。"
version: 2.0.0
license: Complete terms in LICENSE.txt
---

## 技能执行流程图

```mermaid
flowchart TB
    START(["触发"]) --> INPUT{"输入来源?"}

    INPUT -->|设计规范| ID["interface-design<br/>Design Tokens"]
    INPUT -->|设计参考| UX["ui-ux-pro-max<br/>风格/配色/字体检索"]
    INPUT -->|用户直接| DESC["页面/组件描述"]

    ID --> BUILD["构建界面<br/>React 19 + Tailwind CSS v4"]
    UX --> BUILD
    DESC --> BUILD

    BUILD --> UNSLOP["unslop<br/>去 AI 味精修（可选）"]
    UNSLOP --> OUTPUT(["输出: 高质量前端代码"])

    style START fill:#4CAF50
    style OUTPUT fill:#2196F3
```

This skill guides creation of distinctive, production-grade frontend interfaces that avoid generic "AI slop" aesthetics. Implement real working code with exceptional attention to aesthetic details and creative choices.

The user provides frontend requirements: a component, page, application, or interface to build. They may include context about the purpose, audience, or technical constraints.

## Design Thinking

Before coding, understand the context and commit to a BOLD aesthetic direction:
- **Purpose**: What problem does this interface solve? Who uses it?
- **Tone**: Pick an extreme: brutally minimal, maximalist chaos, retro-futuristic, organic/natural, luxury/refined, playful/toy-like, editorial/magazine, brutalist/raw, art deco/geometric, soft/pastel, industrial/utilitarian, etc. There are so many flavors to choose from. Use these for inspiration but design one that is true to the aesthetic direction.
- **Constraints**: Technical requirements (framework, performance, accessibility).
- **Differentiation**: What makes this UNFORGETTABLE? What's the one thing someone will remember?

**CRITICAL**: Choose a clear conceptual direction and execute it with precision. Bold maximalism and refined minimalism both work - the key is intentionality, not intensity.

Then implement working code (React 19 + TypeScript + Tailwind CSS v4) that is:
- Production-grade and functional
- Visually striking and memorable
- Cohesive with a clear aesthetic point-of-view
- Meticulously refined in every detail

## Frontend Aesthetics Guidelines

Focus on:
- **Typography**: Choose fonts that are beautiful, unique, and interesting. Avoid generic fonts like Arial and Inter; opt instead for distinctive choices that elevate the frontend's aesthetics; unexpected, characterful font choices. Pair a distinctive display font with a refined body font.
- **Color & Theme**: Commit to a cohesive aesthetic. Use CSS variables for consistency. Dominant colors with sharp accents outperform timid, evenly-distributed palettes.
- **Motion**: Use animations for effects and micro-interactions. Prioritize CSS-only solutions for HTML. Focus on high-impact moments: one well-orchestrated page load with staggered reveals (animation-delay) creates more delight than scattered micro-interactions. Use scroll-triggering and hover states that surprise.
- **Spatial Composition**: Unexpected layouts. Asymmetry. Overlap. Diagonal flow. Grid-breaking elements. Generous negative space OR controlled density.
- **Backgrounds & Visual Details**: Create atmosphere and depth rather than defaulting to solid colors. Add contextual effects and textures that match the overall aesthetic. Apply creative forms like gradient meshes, noise textures, geometric patterns, layered transparencies, dramatic shadows, decorative borders, custom cursors, and grain overlays.

NEVER use generic AI-generated aesthetics like overused font families (Inter, Roboto, Arial, system fonts), cliched color schemes (particularly purple gradients on white backgrounds), predictable layouts and component patterns, and cookie-cutter design that lacks context-specific character.

Interpret creatively and make unexpected choices that feel genuinely designed for the context. No design should be the same. Vary between light and dark themes, different fonts, different aesthetics. NEVER converge on common choices (Space Grotesk, for example) across generations.

**IMPORTANT**: Match implementation complexity to the aesthetic vision. Maximalist designs need elaborate code with extensive animations and effects. Minimalist or refined designs need restraint, precision, and careful attention to spacing, typography, and subtle details. Elegance comes from executing the vision well.

---

## TabOS 项目协作接口

### 在当前项目中的定位

```
[interface-design 设计方案] → [frontend-design] → [unslop 精修]
[ui-ux-pro-max 风格检索]   →
```

**本角色**：面向 `TabOS`（React 19 + TypeScript + Tailwind CSS v4 + Vite + Chrome MV3）的高质量前端界面构建技能，将设计意图转化为具有清晰视觉层次与精致微交互的真实组件代码。

### 设计原则对接

| interface-design 原则 | TabOS 实现落点 |
|----------------------|----------------------|
| Design Tokens | `src/index.css` CSS 变量 + Tailwind CSS v4 实用类 |
| 布局系统 | CSS Grid / Flexbox 与响应式网格容器 |
| 字体层级 | 优先使用 `public/fonts/` 本地离线字体，避免外部 CDN 断网失效 |
| 色彩体系 | 克制中性层 + 明确强调色，保证壁纸叠加与毛玻璃下的可读性 |
| 动效设计 | 轻量 CSS animations / transitions，兼顾 60fps 流畅度与低开销 |

### 协作约束

- **拒绝平庸**：避免泛滥的紫渐变、刺眼光晕与模板化堆砌；
- **匹配复杂度**：极简组件保持精准克制，复杂面板保持清晰的视觉层级；
- **双端兼容**：实现效果在普通浏览器 Web 与 Chrome MV3 新标签页扩展中保持一致。
