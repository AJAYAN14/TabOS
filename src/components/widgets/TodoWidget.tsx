import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { TodoWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';

interface TodoWidgetProps {
  data: TodoWidgetData;
  widthCells: number;
  heightCells: number;
  onOpenModal: () => void;
}

const GLASS_DOT_COLORS = ['#acb1ff', '#ff6d72', '#43e5f2', '#f8b76a', '#ff6aca'];

const TodoWidgetIcon: React.FC<{ sizeClass?: string }> = ({
  sizeClass = 'h-[3.8vmin] w-[3.8vmin]',
}) => (
  <div
    className={`flex shrink-0 items-center justify-center rounded-[28%] bg-[#202328] ${sizeClass}`}
  >
    <div className="h-[46%] w-[46%] rounded-full border-[0.36vmin] border-[#777bf7]" />
  </div>
);

export const TodoWidget: React.FC<TodoWidgetProps> = ({
  data,
  widthCells,
  heightCells,
  onOpenModal,
}) => {
  const todos = useAppStore((s) => s.todos);
  const lang = useAppStore((s) => s.settings.lang);
  const t = useT();

  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const isGlass = data.name === 'glass';
  const is2x1Slider = widthCells === 2 && heightCells === 1 && !isGlass;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const sliderItems = todos.slice(0, 6);

  useEffect(() => {
    if (!is2x1Slider || paused || sliderItems.length <= 1) return;
    const id = setInterval(() => {
      setSlideIdx((i) => (i + 1) % sliderItems.length);
    }, 7000);
    return () => clearInterval(id);
  }, [is2x1Slider, paused, sliderItems.length]);

  useEffect(() => {
    if (slideIdx >= sliderItems.length) setSlideIdx(0);
  }, [sliderItems.length, slideIdx]);

  if (isGlass) {
    return (
      <div
        onClick={onOpenModal}
        className="flex h-full w-full flex-col justify-between rounded-[3vmin] px-[2.4vmin] py-[2vmin] text-white cursor-pointer select-none overflow-hidden"
        style={{
          background: 'rgba(34, 35, 39, 0.2)',
          backdropFilter: 'blur(7px)',
          WebkitBackdropFilter: 'blur(7px)',
        }}
      >
        <div className="flex items-center gap-[1.4vmin]">
          <TodoWidgetIcon sizeClass="h-[3.4vmin] w-[3.4vmin]" />
          <span className="text-[1.7vmin] font-medium opacity-95">{t.todoTitle}</span>
        </div>

        {todos.length === 0 ? (
          <div className="text-[1.4vmin] opacity-75">{t.addNewTask}</div>
        ) : (
          <div className="space-y-[0.7vmin] overflow-hidden">
            {todos.slice(0, 3).map((item, idx) => (
              <div key={item.id} className="flex items-center gap-[1vmin]">
                <span
                  className="h-[0.8vmin] w-[0.8vmin] shrink-0 rounded-full"
                  style={{ backgroundColor: GLASS_DOT_COLORS[idx % GLASS_DOT_COLORS.length] }}
                />
                <span className="truncate text-[1.4vmin]">{item.title}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (is2x1Slider) {
    const activeTodo = sliderItems[slideIdx];
    return (
      <div
        onClick={onOpenModal}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onWheel={(e) => {
          if (sliderItems.length <= 1) return;
          e.stopPropagation();
          if (e.deltaY > 10) setSlideIdx((i) => (i + 1) % sliderItems.length);
          else if (e.deltaY < -10) setSlideIdx((i) => (i - 1 + sliderItems.length) % sliderItems.length);
        }}
        className="relative flex h-full w-full flex-col justify-between rounded-[3vmin] bg-[#202328] px-[2.4vmin] py-[2vmin] text-white cursor-pointer select-none overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-[1.4vmin] min-w-0">
            <TodoWidgetIcon sizeClass="h-[3.6vmin] w-[3.6vmin]" />
            <span className="truncate text-[1.4vmin] text-white/75">
              {lang === 'zh-CN' ? '别停下，去做就对了' : "Don't stop, do it, just do it"}
            </span>
          </div>

          {sliderItems.length > 1 && (
            <div
              className="flex flex-col items-center gap-[0.55vmin] shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              {sliderItems.map((it, idx) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  className={`h-[0.65vmin] w-[0.65vmin] rounded-full transition cursor-pointer ${
                    idx === slideIdx ? 'bg-[#777bf7] scale-125' : 'bg-white/30'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {activeTodo ? (
          <div
            key={activeTodo.id}
            className="animate-fade rounded-[1.4vmin] bg-[#32343c] px-[1.8vmin] py-[1.2vmin] text-[1.55vmin] truncate"
          >
            {activeTodo.title}
          </div>
        ) : (
          <div className="flex items-center">
            <span className="inline-flex items-center gap-1.5 rounded-[1.2vmin] bg-[#6946ff] px-[1.8vmin] py-[0.8vmin] text-[1.35vmin] font-medium text-white">
              <Plus className="h-[1.6vmin] w-[1.6vmin]" />
              {lang === 'zh-CN' ? '添加任务' : 'Add Task'}
            </span>
          </div>
        )}
      </div>
    );
  }

  if (is2x2) {
    return (
      <div
        onClick={onOpenModal}
        className="flex h-full w-full flex-col rounded-[3vmin] bg-[#202328] p-[2.6vmin] text-white cursor-pointer select-none overflow-hidden"
      >
        <div className="mb-[1.8vmin] flex items-center gap-[1.4vmin]">
          <TodoWidgetIcon sizeClass="h-[3.8vmin] w-[3.8vmin]" />
          <span className="text-[1.9vmin] font-medium">{t.todoTitle}</span>
        </div>

        {todos.length === 0 ? (
          <div className="flex flex-1 items-center justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-[1.4vmin] bg-[#6946ff] px-[2.4vmin] py-[1.1vmin] text-[1.5vmin] font-medium text-white">
              <Plus className="h-[1.8vmin] w-[1.8vmin]" />
              {lang === 'zh-CN' ? '添加任务' : 'Add Task'}
            </span>
          </div>
        ) : (
          <div className="flex-1 space-y-[1.1vmin] overflow-hidden">
            {todos.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="truncate rounded-[1.4vmin] bg-[#32343c] px-[1.8vmin] py-[1.1vmin] text-[1.5vmin] text-white/90"
              >
                {item.title}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      className="flex h-full w-full flex-col overflow-hidden rounded-[3vmin] cursor-pointer select-none"
    >
      <div className="flex h-[36%] shrink-0 items-center justify-center bg-[#212328] px-2 text-[1.75vmin] font-medium text-[#c2c6ff]">
        <span className="truncate">{t.todoTitle}</span>
      </div>
      <div className="flex-1 bg-[#32343c] px-[1.6vmin] py-[1.2vmin] overflow-hidden space-y-[0.7vmin]">
        {todos.length === 0 ? (
          <div className="flex h-full items-center justify-center text-[1.25vmin] text-white/50">
            {t.addNewTask}
          </div>
        ) : (
          todos.slice(0, 3).map((item) => (
            <div key={item.id} className="flex items-center gap-[0.8vmin]">
              <span className="h-[0.7vmin] w-[0.7vmin] shrink-0 rounded-full bg-[#777bf7]" />
              <span className="truncate text-[1.25vmin] text-white/90">{item.title}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
