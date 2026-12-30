import { describe, expect, it, vi } from 'vitest';
import {
  buildAssistantContextSnapshot,
  buildProactiveContextSignals,
  executeProposedAction,
  executeReadOnlyTool,
  isDeleteProposedAction,
  parseToolCallToProposedAction,
  revertProposedAction,
  type AiActionStoreDeps,
  type AiWorkspaceSnapshot,
} from '../aiTools';
import {
  appendContentToNote,
  buildNoteContentFromInput,
  extractChecklistItems,
  markdownToNoteHtml,
  toggleChecklistItemInNote,
} from '../noteMarkdown';
import { buildDynamicQuickPrompts } from '../aiQuickPrompts';
import { getT } from '../../i18n';
import type { NoteFolder, NoteItem, Screen } from '../../types';

const now = new Date('2026-12-30T15:00:00');
const defaultScreens: Screen[] = [
  {
    id: 'screen-1',
    name: '主屏',
    layout: [
      {
        id: 'w-notepad-1',
        position: { x: 0, y: 0, w: 2, h: 2 },
        data: { type: 'notepad', viewType: 'open' },
      },
    ],
  },
];

function createBaseSnapshot(): AiWorkspaceSnapshot {
  const noteFolders: NoteFolder[] = [
    { id: 'folder-work', name: '工作', createdAt: 100 },
    { id: 'folder-life', name: '生活', createdAt: 200 },
  ];
  const longText = `产品评审纪要\n${'第一段详细背景说明内容。'.repeat(20)}\n☐ 确认排期\n☑ 拉齐设计稿`;
  const notes: NoteItem[] = [
    {
      id: 'note-work-1',
      text: longText,
      bodyHtml: markdownToNoteHtml('# 产品评审纪要\n' + '第一段详细背景说明内容。'.repeat(20) + '\n- [ ] 确认排期\n- [x] 拉齐设计稿'),
      folderId: 'folder-work',
      pinned: true,
      dateAdded: 1_700_000_000_000,
      dateModified: 1_700_000_050_000,
      attachments: [
        {
          id: 'att-1',
          name: 'wireframe.png',
          mimeType: 'image/png',
          size: 12345,
          createdAt: 1_700_000_000_000,
        },
      ],
    },
    {
      id: 'note-default-1',
      text: '采购清单\n☐ 牛奶\n☐ 面包',
      folderId: '__default__',
      pinned: false,
      dateAdded: 1_700_000_010_000,
      dateModified: 1_700_000_020_000,
    },
    {
      id: 'note-trash-1',
      text: '旧草稿 已废弃',
      folderId: 'folder-work',
      deletedAt: 1_700_000_060_000,
      dateAdded: 1_699_000_000_000,
      dateModified: 1_699_000_010_000,
    },
  ];
  return {
    lang: 'zh-CN',
    calendars: [{ id: 'cal-personal', name: '个人', color: 'blue', visible: true, createdAt: 0 }],
    calendarEvents: [],
    todoLists: [{ id: 'reminders-default', name: '提醒事项', color: '#007aff', icon: 'list', createdAt: 0 }],
    todos: [],
    notes,
    noteFolders,
    notepadWidgets: [
      {
        refId: 'screen-1:w-notepad-1',
        screenId: 'screen-1',
        itemId: 'w-notepad-1',
        data: { type: 'notepad', viewType: 'open' },
      },
    ],
    habits: [],
  };
}

function createMockStore(snapshot: AiWorkspaceSnapshot): AiActionStoreDeps {
  return {
    todos: [],
    todosHistory: [],
    notes: snapshot.notes.map((n) => ({ ...n })),
    noteFolders: (snapshot.noteFolders ?? []).map((f) => ({ ...f })),
    screens: structuredClone(defaultScreens),
    habits: [],
    calendarEvents: [],
    addCalendarEvent: vi.fn(() => 'ev-new'),
    removeCalendarEvent: vi.fn(),
    restoreCalendarEvents: vi.fn(),
    addTodo: vi.fn(() => 'todo-new'),
    updateTodo: vi.fn(),
    completeTodo: vi.fn(),
    uncompleteTodo: vi.fn(),
    removeTodo: vi.fn(),
    removeTodoHistory: vi.fn(),
    restoreTodos: vi.fn(),
    restoreTodoHistoryItem: vi.fn(),
    addNote: vi.fn(() => 'note-created'),
    editNote: vi.fn(),
    updateNote: vi.fn(),
    toggleNotePin: vi.fn(),
    duplicateNote: vi.fn(() => 'note-dup'),
    moveNoteToFolder: vi.fn(),
    removeNote: vi.fn(),
    softDeleteNote: vi.fn(),
    restoreDeletedNote: vi.fn(),
    permanentlyDeleteNote: vi.fn(),
    emptyTrashNotes: vi.fn(),
    restoreNotes: vi.fn(),
    addNoteFolder: vi.fn(() => 'folder-new'),
    renameNoteFolder: vi.fn(),
    removeNoteFolder: vi.fn(),
    restoreNoteFolderSnapshot: vi.fn(),
    updateScreenItem: vi.fn(),
    commitGridLayout: vi.fn(),
    addHabit: vi.fn(() => 'habit-new'),
    removeHabit: vi.fn(),
    restoreHabits: vi.fn(),
    toggleHabitCheckIn: vi.fn(),
  };
}

describe('noteMarkdown 富文本与清单引擎', () => {
  it('markdownToNoteHtml 安全转义并生成规范标题、清单、表格与代码块', () => {
    const html = markdownToNoteHtml(
      [
        '# 标题 <script>alert(1)</script>',
        '- [ ] 买牛奶',
        '- [x] 写报告',
        '| 项目 | 负责人 |',
        '| --- | --- |',
        '| 接口 | 张三 |',
        '```',
        'const x = 1;',
        '```',
      ].join('\n')
    );
    expect(html).toContain('<h1>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('data-checklist-item="true"');
    expect(html).toContain('data-checked="false"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('<table');
    expect(html).toContain('<pre>');
  });

  it('extractChecklistItems 与 toggleChecklistItemInNote 精准切换清单项状态', () => {
    const note: NoteItem = {
      id: 'n1',
      text: '清单\n☐ 牛奶\n☑ 面包',
      bodyHtml: markdownToNoteHtml('# 清单\n- [ ] 牛奶\n- [x] 面包'),
      dateAdded: 1,
    };
    const items = extractChecklistItems(note);
    expect(items).toEqual([
      { index: 0, text: '牛奶', checked: false },
      { index: 1, text: '面包', checked: true },
    ]);

    const toggled = toggleChecklistItemInNote(note, { text: '牛奶', checked: true });
    expect(toggled).not.toBeNull();
    expect(toggled?.changed).toBe(true);
    expect(toggled?.nextChecked).toBe(true);
    expect(toggled?.text).toContain('☑ 牛奶');
    expect(toggled?.text).toContain('☑ 面包');
  });

  it('appendContentToNote 与 buildNoteContentFromInput 保留原内容与富文本格式', () => {
    const note: NoteItem = {
      id: 'n2',
      text: '购物清单',
      bodyHtml: '<h1>购物清单</h1>',
      dateAdded: 1,
    };
    const appended = appendContentToNote(note, '- [ ] 鸡蛋', 'markdown');
    expect(appended.bodyHtml).toContain('<h1>购物清单</h1>');
    expect(appended.bodyHtml).toContain('data-checklist-item="true"');
    expect(appended.text).toContain('鸡蛋');

    const built = buildNoteContentFromInput('# 周报\n- 完成 **AI 接入**', 'auto');
    expect(built.bodyHtml).toContain('<h1>周报</h1>');
    expect(built.bodyHtml).toContain('<b>AI 接入</b>');
  });
});

describe('aiTools 备忘录全能力链路', () => {
  it('query_notes 默认排除回收站，支持文件夹/置顶/清单/附件筛选', () => {
    const snapshot = createBaseSnapshot();
    const resDefault = JSON.parse(
      executeReadOnlyTool(
        { id: 'q1', type: 'function', function: { name: 'query_notes', arguments: '{}' } },
        snapshot,
        now
      )
    ) as { notes: Array<{ id: string }>; counts: { active: number; trash: number } };
    expect(resDefault.counts.active).toBe(2);
    expect(resDefault.counts.trash).toBe(1);
    expect(resDefault.notes.map((n) => n.id)).not.toContain('note-trash-1');
    expect(resDefault.notes[0].id).toBe('note-work-1');

    const resTrash = JSON.parse(
      executeReadOnlyTool(
        {
          id: 'q2',
          type: 'function',
          function: { name: 'query_notes', arguments: JSON.stringify({ folderId: '__trash__' }) },
        },
        snapshot,
        now
      )
    ) as { notes: Array<{ id: string }> };
    expect(resTrash.notes.map((n) => n.id)).toEqual(['note-trash-1']);

    const resFilter = JSON.parse(
      executeReadOnlyTool(
        {
          id: 'q3',
          type: 'function',
          function: {
            name: 'query_notes',
            arguments: JSON.stringify({ folderId: '工作', hasAttachment: true, pinned: true }),
          },
        },
        snapshot,
        now
      )
    ) as { notes: Array<{ id: string }> };
    expect(resFilter.notes.map((n) => n.id)).toEqual(['note-work-1']);
  });

  it('read_note 读取完整全文（突破 200 字截断）、清单与附件元信息', () => {
    const snapshot = createBaseSnapshot();
    const res = JSON.parse(
      executeReadOnlyTool(
        {
          id: 'r1',
          type: 'function',
          function: { name: 'read_note', arguments: JSON.stringify({ noteId: 'note-work-1' }) },
        },
        snapshot,
        now
      )
    ) as {
      ok: boolean;
      note: {
        text: string;
        checklistItems: Array<{ text: string; checked: boolean }>;
        attachments: Array<{ id: string; isImage: boolean }>;
      };
    };
    expect(res.ok).toBe(true);
    expect(res.note.text.length).toBeGreaterThan(220);
    expect(res.note.checklistItems).toHaveLength(2);
    expect(res.note.attachments).toEqual([
      expect.objectContaining({ id: 'att-1', isImage: true }),
    ]);
  });

  it('上下文快照包含备忘录文件夹与数量，快捷提示词排除回收站', () => {
    const snapshot = createBaseSnapshot();
    const ctx = buildAssistantContextSnapshot(snapshot, now, { userQuery: '帮我整理备忘录' });
    expect(ctx).toContain('folder-work:工作');
    expect(ctx).toContain('有效 2 篇，最近删除 1 篇');
    expect(ctx).toContain('产品评审纪要');

    const trashOnly: NoteItem[] = [
      { id: 't1', text: '回收站内容', deletedAt: Date.now(), dateAdded: 1 },
    ];
    const prompts = buildDynamicQuickPrompts({
      calendars: snapshot.calendars,
      calendarEvents: [],
      todos: [],
      habits: [],
      notes: trashOnly,
      lang: 'zh-CN',
      t: getT('zh-CN'),
      now,
    });
    const notePrompt = prompts.find((p) => p.category === 'note');
    expect(notePrompt?.prompt).not.toContain('回收站内容');
  });

  it('add_note / update_note / append_note / toggle_checklist_item 完整解析、执行与撤销', () => {
    const snapshot = createBaseSnapshot();
    const store = createMockStore(snapshot);

    const addAct = parseToolCallToProposedAction(
      {
        id: 'a1',
        type: 'function',
        function: {
          name: 'add_note',
          arguments: JSON.stringify({
            text: '# 新笔记\n- [ ] 待办项',
            folderId: '工作',
            pinned: true,
          }),
        },
      },
      snapshot,
      now
    );
    expect(addAct?.kind).toBe('add_note');
    if (addAct?.kind === 'add_note') {
      expect(addAct.payload.folderId).toBe('folder-work');
      expect(addAct.payload.pinned).toBe(true);
      const res = executeProposedAction(addAct, store);
      expect(res.ok).toBe(true);
      expect(store.addNote).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          folderId: 'folder-work',
          bodyHtml: expect.stringContaining('data-checklist-item="true"'),
        })
      );
      expect(store.updateNote).toHaveBeenCalledWith('note-created', { pinned: true });
      revertProposedAction(res.undoData, store);
      expect(store.removeNote).toHaveBeenCalledWith('note-created');
    }

    const toggleAct = parseToolCallToProposedAction(
      {
        id: 't1',
        type: 'function',
        function: {
          name: 'toggle_checklist_item',
          arguments: JSON.stringify({
            noteId: 'note-default-1',
            itemText: '牛奶',
            checked: true,
          }),
        },
      },
      snapshot,
      now
    );
    expect(toggleAct?.kind).toBe('toggle_checklist_item');
    if (toggleAct) {
      const res = executeProposedAction(toggleAct, store);
      expect(res.ok).toBe(true);
      expect(store.editNote).toHaveBeenCalledWith(
        'note-default-1',
        expect.stringContaining('☑ 牛奶'),
        expect.any(String)
      );
      revertProposedAction(res.undoData, store);
      expect(store.updateNote).toHaveBeenCalledWith(
        'note-default-1',
        expect.objectContaining({ text: '采购清单\n☐ 牛奶\n☐ 面包' })
      );
    }

    const appendAct = parseToolCallToProposedAction(
      {
        id: 'ap1',
        type: 'function',
        function: {
          name: 'append_note',
          arguments: JSON.stringify({
            noteId: 'note-default-1',
            content: '- [ ] 鸡蛋',
          }),
        },
      },
      snapshot,
      now
    );
    expect(appendAct?.kind).toBe('append_note');
    if (appendAct) {
      const res = executeProposedAction(appendAct, store);
      expect(res.ok).toBe(true);
      expect(store.editNote).toHaveBeenCalledWith(
        'note-default-1',
        expect.stringContaining('鸡蛋'),
        expect.stringContaining('data-checklist-item="true"')
      );
    }
  });

  it('delete_note 默认软删除，支持 restore_note、permanently_delete_note、empty_notes_trash 与高危识别', () => {
    const snapshot = createBaseSnapshot();
    const store = createMockStore(snapshot);

    const softDel = parseToolCallToProposedAction(
      {
        id: 'd1',
        type: 'function',
        function: { name: 'delete_note', arguments: JSON.stringify({ noteId: 'note-work-1' }) },
      },
      snapshot,
      now
    );
    expect(softDel).not.toBeNull();
    if (softDel) {
      expect(isDeleteProposedAction(softDel)).toBe(true);
      const res = executeProposedAction(softDel, store);
      expect(res.ok).toBe(true);
      expect(store.softDeleteNote).toHaveBeenCalledWith('note-work-1');
      expect(store.removeNote).not.toHaveBeenCalled();
      revertProposedAction(res.undoData, store);
      expect(store.updateNote).toHaveBeenCalledWith(
        'note-work-1',
        expect.objectContaining({ pinned: true, deletedAt: undefined })
      );
    }

    // 软删除默认不匹配已在回收站中的笔记
    const delAlreadyTrashed = parseToolCallToProposedAction(
      {
        id: 'd2',
        type: 'function',
        function: { name: 'delete_note', arguments: JSON.stringify({ noteId: 'note-trash-1' }) },
      },
      snapshot,
      now
    );
    expect(delAlreadyTrashed).toBeNull();

    const restoreAct = parseToolCallToProposedAction(
      {
        id: 'r1',
        type: 'function',
        function: { name: 'restore_note', arguments: JSON.stringify({ keyword: '旧草稿' }) },
      },
      snapshot,
      now
    );
    expect(restoreAct?.kind).toBe('restore_note');
    if (restoreAct) {
      const res = executeProposedAction(restoreAct, store);
      expect(res.ok).toBe(true);
      expect(store.restoreDeletedNote).toHaveBeenCalledWith('note-trash-1');
    }

    const emptyAct = parseToolCallToProposedAction(
      { id: 'e1', type: 'function', function: { name: 'empty_notes_trash', arguments: '{}' } },
      snapshot,
      now
    );
    expect(emptyAct?.kind).toBe('empty_notes_trash');
    if (emptyAct) {
      expect(isDeleteProposedAction(emptyAct)).toBe(true);
      const res = executeProposedAction(emptyAct, store);
      expect(res.ok).toBe(true);
      expect(store.emptyTrashNotes).toHaveBeenCalled();
      revertProposedAction(res.undoData, store);
      expect(store.restoreNotes).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'note-trash-1' }),
      ]);
    }
  });

  it('文件夹 CRUD、批量操作与桌面小组件固定均支持无损撤销', () => {
    const snapshot = createBaseSnapshot();
    const store = createMockStore(snapshot);

    const delFolderAct = parseToolCallToProposedAction(
      {
        id: 'f1',
        type: 'function',
        function: { name: 'delete_note_folder', arguments: JSON.stringify({ name: '工作' }) },
      },
      snapshot,
      now
    );
    expect(delFolderAct?.kind).toBe('delete_note_folder');
    if (delFolderAct) {
      expect(isDeleteProposedAction(delFolderAct)).toBe(true);
      const res = executeProposedAction(delFolderAct, store);
      expect(res.ok).toBe(true);
      expect(store.removeNoteFolder).toHaveBeenCalledWith('folder-work');
      revertProposedAction(res.undoData, store);
      expect(store.restoreNoteFolderSnapshot).toHaveBeenCalledWith(
        expect.objectContaining({
          folder: expect.objectContaining({ id: 'folder-work', name: '工作' }),
          affectedNotes: expect.arrayContaining([
            expect.objectContaining({ id: 'note-work-1', pinned: true }),
          ]),
        })
      );
    }

    const batchMove = parseToolCallToProposedAction(
      {
        id: 'bm1',
        type: 'function',
        function: {
          name: 'batch_move_notes',
          arguments: JSON.stringify({
            noteIds: ['note-work-1', 'note-default-1'],
            folderId: '生活',
          }),
        },
      },
      snapshot,
      now
    );
    expect(batchMove?.kind).toBe('batch_move_notes');
    if (batchMove) {
      const res = executeProposedAction(batchMove, store);
      expect(res.ok).toBe(true);
      expect(store.moveNoteToFolder).toHaveBeenCalledTimes(2);
      revertProposedAction(res.undoData, store);
      expect(store.updateNote).toHaveBeenCalledTimes(2);
    }

    const pinWidget = parseToolCallToProposedAction(
      {
        id: 'pw1',
        type: 'function',
        function: {
          name: 'pin_note_to_widget',
          arguments: JSON.stringify({ noteId: 'note-work-1' }),
        },
      },
      snapshot,
      now
    );
    expect(pinWidget?.kind).toBe('pin_note_to_widget');
    if (pinWidget) {
      const res = executeProposedAction(pinWidget, store);
      expect(res.ok).toBe(true);
      expect(store.updateScreenItem).toHaveBeenCalledWith('screen-1', 'w-notepad-1', {
        pinnedNoteId: 'note-work-1',
        viewType: 'closed',
      });
      revertProposedAction(res.undoData, store);
      expect(store.updateScreenItem).toHaveBeenCalledWith('screen-1', 'w-notepad-1', {
        pinnedNoteId: undefined,
        viewType: 'open',
      });
    }
  });

  it('回收站堆积 >= 10 篇时生成主动清理信号', () => {
    const snapshot = createBaseSnapshot();
    const trashNotes: NoteItem[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `trash-${idx}`,
      text: `废弃笔记 ${idx}`,
      deletedAt: Date.now(),
      dateAdded: 1,
    }));
    const signals = buildProactiveContextSignals(
      { ...snapshot, notes: trashNotes },
      now
    );
    expect(signals.some((s) => s.category === 'note' && s.text.includes('12'))).toBe(true);
  });
});
