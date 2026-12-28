import { describe, expect, it } from 'vitest';
import {
  normalizeInlineEmphasis,
  parseAiMarkdown,
  parseInlineMarkdown,
  type MarkdownInlineNode,
} from '../aiMarkdown';

function flattenText(nodes: MarkdownInlineNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text' || node.type === 'code') return node.value;
      if (node.type === 'br') return '\n';
      return flattenText(node.children);
    })
    .join('');
}

describe('normalizeInlineEmphasis', () => {
  it('修剪中文加粗闭合星号前的多余空格', () => {
    expect(normalizeInlineEmphasis('**明天（12/26 周六） **: 晴')).toBe(
      '**明天（12/26 周六）**: 晴'
    );
    expect(normalizeInlineEmphasis('** 重点提醒 **')).toBe('**重点提醒**');
  });

  it('保护行内代码与数学幂运算符', () => {
    expect(normalizeInlineEmphasis('示例 `** 保持原样 **` 与 **有效 **')).toBe(
      '示例 `** 保持原样 **` 与 **有效**'
    );
    expect(normalizeInlineEmphasis('2 ** 3 ** 4')).toBe('2 ** 3 ** 4');
  });
});

describe('parseAiMarkdown', () => {
  it('正确解析截图同款天气回复中的加粗与无序列表', () => {
    const sample = [
      '刚帮你刷新了天气小组件，数据是最新的（22:36 更新）🌙',
      '',
      '**常熟 · 现在**',
      '- 气温 2℃，体感 -2℃，晴',
      '- 北风 4 级，湿度 59%，能见度 9km',
      '- 未来两小时无降水',
      '',
      '**明天（12/26 周六） **: 晴，-4℃～0℃，全天都在冰点以下，是这几天最冷的一天 ❄️',
      '',
      '**未来一周**：27 日 -4~3℃，28 日起回暖到 8~10℃，以多云为主，没有降水。',
      '',
      '💡 贴心提醒：',
      '- 今晚体感已经到 -2℃，出门记得穿厚外套。',
      '- 明天最高才 0℃，帽子围巾都安排上。',
    ].join('\n');

    const blocks = parseAiMarkdown(sample);
    expect(blocks.map((b) => b.type)).toEqual([
      'paragraph',
      'paragraph',
      'list',
      'paragraph',
      'paragraph',
      'paragraph',
      'list',
    ]);

    const nowBlock = blocks[1];
    expect(nowBlock.type === 'paragraph' && nowBlock.children[0].type).toBe('strong');
    if (nowBlock.type === 'paragraph' && nowBlock.children[0].type === 'strong') {
      expect(flattenText(nowBlock.children[0].children)).toBe('常熟 · 现在');
    }

    const firstList = blocks[2];
    expect(firstList.type).toBe('list');
    if (firstList.type === 'list') {
      expect(firstList.ordered).toBe(false);
      expect(firstList.items).toHaveLength(3);
    }

    const tomorrowBlock = blocks[3];
    expect(tomorrowBlock.type).toBe('paragraph');
    if (tomorrowBlock.type === 'paragraph') {
      expect(tomorrowBlock.children[0].type).toBe('strong');
      if (tomorrowBlock.children[0].type === 'strong') {
        expect(flattenText(tomorrowBlock.children[0].children)).toBe('明天（12/26 周六）');
      }
      expect(tomorrowBlock.children[1]).toEqual({
        type: 'text',
        value: ': 晴，-4℃～0℃，全天都在冰点以下，是这几天最冷的一天 ❄️',
      });
    }

    const weekBlock = blocks[4];
    expect(weekBlock.type).toBe('paragraph');
    if (weekBlock.type === 'paragraph') {
      expect(weekBlock.children[0].type).toBe('strong');
      if (weekBlock.children[0].type === 'strong') {
        expect(flattenText(weekBlock.children[0].children)).toBe('未来一周');
      }
    }
  });

  it('支持标题、有序列表、嵌套列表、任务列表、引用与分隔线', () => {
    const md = [
      '# 一级标题',
      '##### 五级折叠为四级',
      '> 引用中的**重点**',
      '---',
      '1. 第一步',
      '   - 子项 A',
      '- [x] 已完成任务',
      '- [ ] 待办任务',
    ].join('\n');

    const blocks = parseAiMarkdown(md);
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1 });
    expect(blocks[1]).toMatchObject({ type: 'heading', level: 4 });
    expect(blocks[2].type).toBe('blockquote');
    expect(blocks[3]).toEqual({ type: 'hr' });

    const ol = blocks[4];
    expect(ol.type).toBe('list');
    if (ol.type === 'list') {
      expect(ol.ordered).toBe(true);
      expect(flattenText(ol.items[0].children)).toBe('第一步');
      expect(ol.items[0].subBlocks).toHaveLength(1);
      expect(ol.items[0].subBlocks[0].type).toBe('list');
      if (ol.items[0].subBlocks[0].type === 'list') {
        expect(flattenText(ol.items[0].subBlocks[0].items[0].children)).toBe('子项 A');
      }
    }

    const tasks = blocks[5];
    expect(tasks.type).toBe('list');
    if (tasks.type === 'list') {
      expect(tasks.items[0].checked).toBe(true);
      expect(flattenText(tasks.items[0].children)).toBe('已完成任务');
      expect(tasks.items[1].checked).toBe(false);
      expect(flattenText(tasks.items[1].children)).toBe('待办任务');
    }
  });

  it('支持 GFM 表格与对齐方式，并保护行内代码中的竖线', () => {
    const md = [
      '| 日期 | 天气 | 气温 |',
      '| :--- | :---: | ---: |',
      '| 今天 | 晴 `a|b` | 2℃ |',
      '| 明天 | **晴** | -4~0℃ |',
    ].join('\n');

    const blocks = parseAiMarkdown(md);
    expect(blocks).toHaveLength(1);
    const table = blocks[0];
    expect(table.type).toBe('table');
    if (table.type === 'table') {
      expect(table.aligns).toEqual(['left', 'center', 'right']);
      expect(table.headers).toHaveLength(3);
      expect(table.rows).toHaveLength(2);
      expect(flattenText(table.rows[0][1])).toBe('晴 a|b');
      expect(table.rows[1][1][0].type).toBe('strong');
    }
  });

  it('支持围栏代码块及流式未闭合兜底', () => {
    const md = '```ts\nconst a = **1**;\nconst b = 2;';
    const blocks = parseAiMarkdown(md);
    expect(blocks).toEqual([
      {
        type: 'code_block',
        lang: 'ts',
        code: 'const a = **1**;\nconst b = 2;',
        closed: false,
      },
    ]);
  });

  it('保护下划线标识符、乘法式和未闭合行内标记不被误解析', () => {
    expect(parseInlineMarkdown('调用 query_weather 和 add_todo')).toEqual([
      { type: 'text', value: '调用 query_weather 和 add_todo' },
    ]);
    expect(parseInlineMarkdown('面积 = 2 * 3 * 4')).toEqual([
      { type: 'text', value: '面积 = 2 * 3 * 4' },
    ]);
    expect(parseInlineMarkdown('**正在输出中')).toEqual([
      { type: 'text', value: '**正在输出中' },
    ]);
  });

  it('支持安全链接并拒绝危险协议和无协议相对路径', () => {
    const nodes = parseInlineMarkdown(
      '[官网](https://example.com/a_(b)) [坏链](javascript:alert(1)) [本地](./a.md) [数据](data:text/html,hi)'
    );
    const links = nodes.filter((n) => n.type === 'link');
    expect(links).toHaveLength(1);
    if (links[0].type === 'link') {
      expect(links[0].href).toBe('https://example.com/a_(b)');
      expect(flattenText(links[0].children)).toBe('官网');
    }
    const rendered = flattenText(nodes);
    expect(rendered).toContain('[坏链](javascript:alert(1))');
    expect(rendered).toContain('[本地](./a.md)');
    expect(rendered).toContain('[数据](data:text/html,hi)');
  });

  it('自动识别裸 URL 并剥离末尾标点、保护成对括号与行内代码', () => {
    const nodes = parseInlineMarkdown(
      '网址是：https://gemini.google.com/app，参考 (https://en.wikipedia.org/wiki/Foo_(bar)). 还有 `https://raw.example.com`'
    );
    const links = nodes.filter((n) => n.type === 'link');
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({
      type: 'link',
      href: 'https://gemini.google.com/app',
    });
    expect(links[1]).toMatchObject({
      type: 'link',
      href: 'https://en.wikipedia.org/wiki/Foo_(bar)',
    });
    expect(nodes.some((n) => n.type === 'code' && n.value === 'https://raw.example.com')).toBe(
      true
    );
    expect(flattenText(nodes)).toContain('，参考 (');
    expect(flattenText(nodes)).toContain('). 还有 ');
  });

  it('超长重复星号输入可在极短时间内线性完成', () => {
    const evil = '*'.repeat(20000) + '结尾';
    const start = Date.now();
    const nodes = parseInlineMarkdown(evil);
    expect(Date.now() - start).toBeLessThan(200);
    expect(nodes[0].type).toBe('text');
  });

  it('支持行内代码、删除线、斜体、加粗斜体和段内单换行', () => {
    const nodes = parseInlineMarkdown('***极重点*** ~~删除~~ *斜体* `**字面**`\n第二行');
    expect(nodes.map((n) => n.type)).toEqual([
      'strong_em',
      'text',
      'del',
      'text',
      'em',
      'text',
      'code',
      'br',
      'text',
    ]);
  });
});
