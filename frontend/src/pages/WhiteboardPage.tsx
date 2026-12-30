import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getRtdb, ref, set, onValue, off } from '../lib/rtdb';
import {
  Pen,
  Square,
  Circle,
  Minus,
  Type,
  Eraser,
  Undo2,
  Redo2,
  Grid,
  Download,
  Save,
  Trash2,
  Move,
} from 'lucide-react';
import { MeetingSession, WhiteboardRecord } from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';

type Tool = 'pen' | 'line' | 'rect' | 'circle' | 'text' | 'eraser' | 'select';

interface DrawElement {
  id: string;
  tool: Tool;
  color: string;
  lineWidth: number;
  fontSize?: number;
  width?: number;
  height?: number;
  points?: Array<{ x: number; y: number }>;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  text?: string;
}

const COLORS = ['#0f172a', '#4f46e5', '#059669', '#dc2626', '#d97706', '#0284c7'];

const DEFAULT_TEXT_FONT_SIZE = 26;
const DEFAULT_TEXT_WIDTH = 360;
const DEFAULT_TEXT_HEIGHT = 120;
const MIN_TEXT_WIDTH = 180;
const MIN_TEXT_HEIGHT = 80;

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const result: string[] = [];
  const paragraphs = text.split('\n');
  for (const para of paragraphs) {
    if (para === '') {
      result.push('');
      continue;
    }
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) result.push(current);
        current = word;
      }
    }
    if (current) result.push(current);
  }
  return result;
}

export const WhiteboardPage: React.FC = () => {
  const fgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#0f172a');
  const [lineWidth, setLineWidth] = useState(3);
  const [strokeSize, setStrokeSize] = useState(20);
  const [background, setBackground] = useState<'grid' | 'blank'>('blank');
  const [title, setTitle] = useState('Lecture Whiteboard');
  const [meetingId, setMeetingId] = useState('');
  const [boardId, setBoardId] = useState<string | undefined>(undefined);

  const [elements, setElements] = useState<DrawElement[]>([]);
  const [redoStack, setRedoStack] = useState<DrawElement[]>([]);
  const [draft, setDraft] = useState<DrawElement | null>(null);

  // RTDB whiteboard sync (Phase 2F)
  const [searchParams] = useSearchParams();
  const roomId = searchParams.get('room');
  const isRemoteUpdate = useRef(false);
  useEffect(() => {
    if (!roomId) return;
    const db = getRtdb();
    if (!db) return;
    const wbRef = ref(db, `classrooms/${roomId}/whiteboardElements`);
    const unsub = onValue(wbRef, (snap) => {
      const val = snap.val();
      if (val && Array.isArray(val)) {
        isRemoteUpdate.current = true;
        setElements(val);
      }
    });
    return () => off(wbRef, 'value', unsub);
  }, [roomId]);

  // Sync local elements to RTDB (debounced)
  useEffect(() => {
    if (!roomId || isRemoteUpdate.current) {
      isRemoteUpdate.current = false;
      return;
    }
    const db = getRtdb();
    if (!db) return;
    const timer = setTimeout(() => {
      const wbRef = ref(db, `classrooms/${roomId}/whiteboardElements`);
      set(wbRef, elements);
    }, 300);
    return () => clearTimeout(timer);
  }, [elements, roomId]);
  const [showStrokeSize, setShowStrokeSize] = useState(false);
  const [textEditingId, setTextEditingId] = useState<string | null>(null);
  const textEditingIdRef = useRef<string | null>(null);
  textEditingIdRef.current = textEditingId;
  const [textEditingPos, setTextEditingPos] = useState<{ x: number; y: number } | null>(null);
  const [textEditingScreenPos, setTextEditingScreenPos] = useState<{ x: number; y: number } | null>(null);
  const [textEditFontSize, setTextEditFontSize] = useState(DEFAULT_TEXT_FONT_SIZE);
  const [textEditWidth, setTextEditWidth] = useState(DEFAULT_TEXT_WIDTH);
  const [textEditHeight, setTextEditHeight] = useState(DEFAULT_TEXT_HEIGHT);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingShapeId, setDraggingShapeId] = useState<string | null>(null);
  const [shapeDragOffset, setShapeDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [resizingShape, setResizingShape] = useState<{
    id: string;
    handle: 'nw' | 'ne' | 'sw' | 'se' | 'start' | 'end' | 'radius';
  } | null>(null);
  const [draggingTextId, setDraggingTextId] = useState<string | null>(null);
  const [draggingOffset, setDraggingOffset] = useState<{ x: number; y: number } | null>(null);
  const [resizingTextId, setResizingTextId] = useState<string | null>(null);

  const [savedBoards, setSavedBoards] = useState<WhiteboardRecord[]>([]);
  const [meetings, setMeetings] = useState<MeetingSession[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  // Auto-focus textarea when text editing starts
  useEffect(() => {
    if (textEditingId && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [textEditingId]);

  useEffect(() => {
    Promise.all([
      apiRequest<{ whiteboards: WhiteboardRecord[] }>('/whiteboards').catch(() => ({
        whiteboards: [],
      })),
      apiRequest<{ meetings: MeetingSession[] }>('/meetings').catch(() => ({
        meetings: [],
      })),
    ]).then(([wb, mt]) => {
      setSavedBoards(wb.whiteboards);
      setMeetings(mt.meetings);
    });
  }, []);

  // Draw grid onto background canvas once (never touched by eraser)
  const drawBackground = useCallback(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (background === 'grid') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
    }
  }, [background]);

  // Redraw all drawing elements onto foreground canvas
  const drawForeground = useCallback(() => {
    const canvas = fgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const all = draft ? [...elements, draft] : elements;
    for (const el of all) {
      // Use destination-out for eraser so it erases foreground strokes transparently without hiding the background grid
      ctx.globalCompositeOperation = el.tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = el.tool === 'eraser' ? 'rgba(0,0,0,1)' : el.color;
      ctx.fillStyle = el.color;
      ctx.lineWidth = el.lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if ((el.tool === 'pen' || el.tool === 'eraser') && el.points?.length) {
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (let i = 1; i < el.points.length; i++) {
          ctx.lineTo(el.points[i].x, el.points[i].y);
        }
        ctx.stroke();
      } else if (
        el.tool === 'line' &&
        el.x1 !== undefined &&
        el.y1 !== undefined &&
        el.x2 !== undefined &&
        el.y2 !== undefined
      ) {
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1);
        ctx.lineTo(el.x2, el.y2);
        ctx.stroke();
      } else if (
        el.tool === 'rect' &&
        el.x1 !== undefined &&
        el.y1 !== undefined &&
        el.x2 !== undefined &&
        el.y2 !== undefined
      ) {
        ctx.strokeRect(el.x1, el.y1, el.x2 - el.x1, el.y2 - el.y1);
      } else if (
        el.tool === 'circle' &&
        el.x1 !== undefined &&
        el.y1 !== undefined &&
        el.x2 !== undefined &&
        el.y2 !== undefined
      ) {
        const r = Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
        ctx.beginPath();
        ctx.arc(el.x1, el.y1, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (el.tool === 'text' && el.text && el.x1 !== undefined && el.y1 !== undefined) {
        if (el.id === textEditingId) continue;
        const fs = el.fontSize ?? DEFAULT_TEXT_FONT_SIZE;
        const w = el.width ?? DEFAULT_TEXT_WIDTH;
        const h = el.height ?? DEFAULT_TEXT_HEIGHT;
        const pad = 6;
        ctx.font = `${fs}px Inter, sans-serif`;
        ctx.fillStyle = el.color;
        const lines = wrapCanvasLines(ctx, el.text, Math.max(40, w - pad * 2));
        const lineHeight = fs * 1.25;
        lines.forEach((line, idx) => {
          ctx.fillText(line, el.x1! + pad, el.y1! + pad + fs * 0.85 + idx * lineHeight);
        });
        if (el.id === selectedId) {
          ctx.strokeStyle = '#4f46e5';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 5]);
          ctx.strokeRect(el.x1, el.y1, w, h);
          ctx.setLineDash([]);
        }
      }
      }
    ctx.globalCompositeOperation = 'source-over';
    // Draw selection highlight & resize handles for selected element
    if (selectedId) {
      const sel = elements.find((el) => el.id === selectedId);
      if (sel) {
        const drawHandle = (hx: number, hy: number) => {
          ctx.save();
          ctx.setLineDash([]);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#4f46e5';
          ctx.lineWidth = 2;
          ctx.fillRect(hx - 5, hy - 5, 10, 10);
          ctx.strokeRect(hx - 5, hy - 5, 10, 10);
          ctx.restore();
        };

        ctx.strokeStyle = '#4f46e5';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        if (sel.tool === 'rect' && sel.x1 !== undefined && sel.y1 !== undefined && sel.x2 !== undefined && sel.y2 !== undefined) {
          const minX = Math.min(sel.x1, sel.x2);
          const maxX = Math.max(sel.x1, sel.x2);
          const minY = Math.min(sel.y1, sel.y2);
          const maxY = Math.max(sel.y1, sel.y2);
          ctx.strokeRect(minX - 4, minY - 4, maxX - minX + 8, maxY - minY + 8);
          drawHandle(minX, minY);
          drawHandle(maxX, minY);
          drawHandle(minX, maxY);
          drawHandle(maxX, maxY);
        } else if (sel.tool === 'circle' && sel.x1 !== undefined && sel.y1 !== undefined && sel.x2 !== undefined && sel.y2 !== undefined) {
          const r = Math.hypot(sel.x2 - sel.x1, sel.y2 - sel.y1);
          ctx.beginPath();
          ctx.arc(sel.x1, sel.y1, r + 4, 0, Math.PI * 2);
          ctx.stroke();
          drawHandle(sel.x1 + r, sel.y1);
          drawHandle(sel.x1 - r, sel.y1);
          drawHandle(sel.x1, sel.y1 + r);
          drawHandle(sel.x1, sel.y1 - r);
        } else if (sel.tool === 'text' && sel.x1 !== undefined && sel.y1 !== undefined && sel.id !== textEditingId) {
          const w = sel.width ?? DEFAULT_TEXT_WIDTH;
          const h = sel.height ?? DEFAULT_TEXT_HEIGHT;
          ctx.strokeRect(sel.x1 - 2, sel.y1 - 2, w + 4, h + 4);
          drawHandle(sel.x1 + w, sel.y1 + h);
        } else if (sel.tool === 'line' && sel.x1 !== undefined && sel.y1 !== undefined && sel.x2 !== undefined && sel.y2 !== undefined) {
          ctx.beginPath();
          ctx.moveTo(sel.x1, sel.y1);
          ctx.lineTo(sel.x2, sel.y2);
          ctx.stroke();
          drawHandle(sel.x1, sel.y1);
          drawHandle(sel.x2, sel.y2);
        }
        ctx.setLineDash([]);
      }
    }
  }, [elements, draft, selectedId, textEditingId]);

  useEffect(() => {
    drawBackground();
  }, [drawBackground]);

  useEffect(() => {
    drawForeground();
  }, [drawForeground]);

  const getCoords = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = fgCanvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY,
      };
    },
    []
  );

  const handlePointerDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = fgCanvasRef.current;
      if (!canvas) return;

      if (textEditingId) {
        const el = elements.find((el) => el.id === textEditingId);
        const textVal = el?.tool === 'text' ? (el.text || '').trim() : '';
        if (textVal) {
          setElements((prev) =>
            prev.map((item) =>
              item.id === textEditingId ? { ...item, text: textVal } : item
            )
          );
        } else {
          setElements((prev) => prev.filter((item) => item.id !== textEditingId));
        }
        setTextEditingId(null);
        setTextEditingPos(null);
setTextEditingScreenPos(null);
      }

      const pt = getCoords(e);
      const near = (hx: number, hy: number) => Math.hypot(pt.x - hx, pt.y - hy) <= 12;

      // 1. Always allow dragging resize handles on the currently selected shape/text
      if (selectedId) {
        const sel = elements.find((el) => el.id === selectedId);
        if (sel) {
          if (sel.tool === 'rect' && sel.x1 !== undefined && sel.y1 !== undefined && sel.x2 !== undefined && sel.y2 !== undefined) {
            const minX = Math.min(sel.x1, sel.x2);
            const maxX = Math.max(sel.x1, sel.x2);
            const minY = Math.min(sel.y1, sel.y2);
            const maxY = Math.max(sel.y1, sel.y2);
            if (near(minX, minY)) { setResizingShape({ id: sel.id, handle: 'nw' }); return; }
            if (near(maxX, minY)) { setResizingShape({ id: sel.id, handle: 'ne' }); return; }
            if (near(minX, maxY)) { setResizingShape({ id: sel.id, handle: 'sw' }); return; }
            if (near(maxX, maxY)) { setResizingShape({ id: sel.id, handle: 'se' }); return; }
          } else if (sel.tool === 'circle' && sel.x1 !== undefined && sel.y1 !== undefined && sel.x2 !== undefined && sel.y2 !== undefined) {
            const r = Math.hypot(sel.x2 - sel.x1, sel.y2 - sel.y1);
            if (near(sel.x1 + r, sel.y1) || near(sel.x1 - r, sel.y1) || near(sel.x1, sel.y1 + r) || near(sel.x1, sel.y1 - r)) {
              setResizingShape({ id: sel.id, handle: 'radius' });
              return;
            }
          } else if (sel.tool === 'line' && sel.x1 !== undefined && sel.y1 !== undefined && sel.x2 !== undefined && sel.y2 !== undefined) {
            if (near(sel.x1, sel.y1)) { setResizingShape({ id: sel.id, handle: 'start' }); return; }
            if (near(sel.x2, sel.y2)) { setResizingShape({ id: sel.id, handle: 'end' }); return; }
          } else if (sel.tool === 'text' && sel.x1 !== undefined && sel.y1 !== undefined) {
            const w = sel.width ?? DEFAULT_TEXT_WIDTH;
            const h = sel.height ?? DEFAULT_TEXT_HEIGHT;
            if (near(sel.x1 + w, sel.y1 + h)) {
              setResizingShape({ id: sel.id, handle: 'se' });
              return;
            }
          }
        }
      }

      // 2. Direct click-to-select & move for shapes (even without switching to Move toggle)
      if (tool === 'select' || tool === 'rect' || tool === 'circle' || tool === 'line') {
        const hit = [...elements].reverse().find((el) => {
          if (el.tool === 'rect' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
            const minX = Math.min(el.x1, el.x2) - 6;
            const maxX = Math.max(el.x1, el.x2) + 6;
            const minY = Math.min(el.y1, el.y2) - 6;
            const maxY = Math.max(el.y1, el.y2) + 6;
            return pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY;
          }
          if (el.tool === 'circle' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
            const r = Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
            return Math.hypot(pt.x - el.x1, pt.y - el.y1) <= r + 6;
          }
          if (el.tool === 'line' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
            const len = Math.hypot(el.x2 - el.x1, el.y2 - el.y1) || 1;
            const d = Math.abs((el.y2 - el.y1) * pt.x - (el.x2 - el.x1) * pt.y + el.x2 * el.y1 - el.y2 * el.x1) / len;
            return d < 10;
          }
          if (el.tool === 'text' && el.x1 !== undefined && el.y1 !== undefined) {
            const w = el.width ?? DEFAULT_TEXT_WIDTH;
            const h = el.height ?? DEFAULT_TEXT_HEIGHT;
            return pt.x >= el.x1 && pt.x <= el.x1 + w && pt.y >= el.y1 && pt.y <= el.y1 + h;
          }
          if (tool === 'select' && (el.tool === 'pen' || el.tool === 'eraser') && el.points?.length) {
            return el.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 10);
          }
          return false;
        });
        if (hit) {
          setSelectedId(hit.id);
          setDraggingShapeId(hit.id);
          const refX = hit.x1 ?? hit.points?.[0]?.x ?? 0;
          const refY = hit.y1 ?? hit.points?.[0]?.y ?? 0;
          setShapeDragOffset({ x: pt.x - refX, y: pt.y - refY });
          return;
        }
        setSelectedId(null);
        if (tool === 'select') {
          return;
        }
      }

      if (tool === 'text') {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const pt = {
          x: (e.clientX - rect.left) * scaleX,
          y: (e.clientY - rect.top) * scaleY,
        };
        // Check if clicking on an existing text box -> edit it
        const existingText = [...elements]
          .filter((el) => el.tool === 'text')
          .reverse()
          .find((el) => {
            const w = el.width ?? DEFAULT_TEXT_WIDTH;
            const h = el.height ?? DEFAULT_TEXT_HEIGHT;
            return el.x1 !== undefined && el.y1 !== undefined
              ? pt.x >= el.x1 && pt.x <= el.x1 + w && pt.y >= el.y1 && pt.y <= el.y1 + h
              : false;
          });
        if (existingText) {
          textEditingIdRef.current = existingText.id;
          setTextEditingId(existingText.id);
          setTextEditingPos({ x: existingText.x1!, y: existingText.y1! });
          setTextEditingScreenPos({
            x: rect.left + existingText.x1! / scaleX,
            y: rect.top + existingText.y1! / scaleY,
          });
          setTextEditFontSize(existingText.fontSize ?? DEFAULT_TEXT_FONT_SIZE);
          setTextEditWidth(existingText.width ?? DEFAULT_TEXT_WIDTH);
          setTextEditHeight(existingText.height ?? DEFAULT_TEXT_HEIGHT);
          return;
        }
        const id = crypto.randomUUID();
        const clampedX = Math.max(8, Math.min(pt.x, canvas.width - (DEFAULT_TEXT_WIDTH + 10)));
        const clampedY = Math.max(8, Math.min(pt.y, canvas.height - (DEFAULT_TEXT_HEIGHT + 14)));
        setElements((prev) => [
          ...prev,
          {
            id,
            tool: 'text',
            color,
            lineWidth,
            fontSize: DEFAULT_TEXT_FONT_SIZE,
            width: DEFAULT_TEXT_WIDTH,
            height: DEFAULT_TEXT_HEIGHT,
            x1: clampedX,
            y1: clampedY,
            text: '',
          },
        ]);
        textEditingIdRef.current = id;
        setTextEditingId(id);
        setTextEditingPos({ x: clampedX, y: clampedY });
        setTextEditingScreenPos({
          x: rect.left + clampedX / scaleX,
          y: rect.top + clampedY / scaleY,
        });
        setTextEditFontSize(DEFAULT_TEXT_FONT_SIZE);
        setTextEditWidth(DEFAULT_TEXT_WIDTH);
        setTextEditHeight(DEFAULT_TEXT_HEIGHT);
        setRedoStack([]);
        return;
      }

      setDraft({
        id: crypto.randomUUID(),
        tool,
        color,
        lineWidth: tool === 'eraser' ? strokeSize : lineWidth,
        points: tool === 'pen' || tool === 'eraser' ? [getCoords(e)] : undefined,
        x1: getCoords(e).x,
        y1: getCoords(e).y,
        x2: getCoords(e).x,
        y2: getCoords(e).y,
      });
    },
    [tool, color, lineWidth, strokeSize, getCoords, textEditingId, elements, selectedId]
  );

  const handlePointerMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (resizingShape) {
        const pt = getCoords(e);
        setElements((prev) =>
          prev.map((el) => {
            if (el.id !== resizingShape.id) return el;
            if (el.tool === 'rect' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
              const minX = Math.min(el.x1, el.x2);
              const maxX = Math.max(el.x1, el.x2);
              const minY = Math.min(el.y1, el.y2);
              const maxY = Math.max(el.y1, el.y2);
              if (resizingShape.handle === 'nw') return { ...el, x1: pt.x, y1: pt.y, x2: maxX, y2: maxY };
              if (resizingShape.handle === 'ne') return { ...el, x1: minX, y1: pt.y, x2: pt.x, y2: maxY };
              if (resizingShape.handle === 'sw') return { ...el, x1: pt.x, y1: minY, x2: maxX, y2: pt.y };
              if (resizingShape.handle === 'se') return { ...el, x1: minX, y1: minY, x2: pt.x, y2: pt.y };
            }
            if (el.tool === 'circle') {
              return { ...el, x2: pt.x, y2: pt.y };
            }
            if (el.tool === 'line') {
              if (resizingShape.handle === 'start') return { ...el, x1: pt.x, y1: pt.y };
              if (resizingShape.handle === 'end') return { ...el, x2: pt.x, y2: pt.y };
            }
            if (el.tool === 'text' && el.x1 !== undefined && el.y1 !== undefined) {
              return {
                ...el,
                width: Math.max(MIN_TEXT_WIDTH, pt.x - el.x1),
                height: Math.max(MIN_TEXT_HEIGHT, pt.y - el.y1),
              };
            }
            return el;
          })
        );
        return;
      }
      if (draggingShapeId && shapeDragOffset) {
        const pt = getCoords(e);
        setElements((prev) =>
          prev.map((el) => {
            if (el.id !== draggingShapeId) return el;
            const dx = pt.x - shapeDragOffset.x - (el.x1 ?? el.points?.[0]?.x ?? 0);
            const dy = pt.y - shapeDragOffset.y - (el.y1 ?? el.points?.[0]?.y ?? 0);
            if (el.x1 !== undefined) el.x1 += dx;
            if (el.y1 !== undefined) el.y1 += dy;
            if (el.x2 !== undefined) el.x2 += dx;
            if (el.y2 !== undefined) el.y2 += dy;
            if (el.points) {
              el.points = el.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
            }
            return { ...el };
          })
        );
        return;
      }
      if (!draft) return;
      const pt = getCoords(e);
      if (draft.tool === 'pen' || draft.tool === 'eraser') {
        setDraft({ ...draft, points: [...(draft.points || []), pt] });
      } else {
        setDraft({ ...draft, x2: pt.x, y2: pt.y });
      }
    },
    [draft, getCoords, draggingShapeId, shapeDragOffset, resizingShape]
  );

  const handlePointerUp = useCallback(() => {
    if (resizingShape) {
      setResizingShape(null);
      return;
    }
    if (draggingShapeId) {
      setDraggingShapeId(null);
      setShapeDragOffset(null);
      return;
    }
    if (!draft) return;
    setElements((prev) => [...prev, draft]);
    setRedoStack([]);
    setDraft(null);
  }, [draft, draggingShapeId, resizingShape]);

  const handleUndo = useCallback(() => {
    if (elements.length === 0) return;
    const last = elements[elements.length - 1];
    setElements(elements.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);
  }, [elements]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack(redoStack.slice(0, -1));
    setElements((prev) => [...prev, next]);
  }, [redoStack]);

  const handleClearAll = useCallback(() => {
    setElements([]);
    setRedoStack([]);
    setDraft(null);
    setStatus('Canvas cleared.');
    setTimeout(() => setStatus(null), 2000);
  }, []);

  const handleExportPng = useCallback(() => {
    const fg = fgCanvasRef.current;
    const bg = bgCanvasRef.current;
    if (!fg || !bg) return;
    const combo = document.createElement('canvas');
    combo.width = fg.width;
    combo.height = fg.height;
    const cctx = combo.getContext('2d');
    if (!cctx) return;
    cctx.drawImage(bg, 0, 0);
    cctx.drawImage(fg, 0, 0);
    const url = combo.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/\s+/g, '-')}.png`;
    a.click();
  }, [title]);

  const handlePrintPdf = useCallback(() => {
    const fg = fgCanvasRef.current;
    const bg = bgCanvasRef.current;
    if (!fg || !bg) return;
    const combo = document.createElement('canvas');
    combo.width = fg.width;
    combo.height = fg.height;
    const cctx = combo.getContext('2d');
    if (!cctx) return;
    cctx.drawImage(bg, 0, 0);
    cctx.drawImage(fg, 0, 0);
    const dataUrl = combo.toDataURL('image/png');
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(
      `<html><head><title>${title}</title></head><body style="margin:0;display:flex;justify-content:center;align-items:center;height:100vh;"><img src="${dataUrl}" style="max-width:100%;max-height:100%;" onload="window.print()" /></body></html>`
    );
    win.document.close();
  }, [title]);

  const handleSaveBoard = async () => {
    try {
      const res = await apiRequest<{ whiteboard: WhiteboardRecord }>('/whiteboards', {
        method: 'POST',
        body: JSON.stringify({
          id: boardId,
          meetingId: meetingId || undefined,
          title,
          background,
          elementsJson: JSON.stringify(elements),
        }),
      });
      setBoardId(res.whiteboard.id);
      setStatus('Whiteboard saved.');
      setTimeout(() => setStatus(null), 2000);
      const list = await apiRequest<{ whiteboards: WhiteboardRecord[] }>('/whiteboards');
      setSavedBoards(list.whiteboards);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Save failed.');
      setTimeout(() => setStatus(null), 3000);
    }
  };

  const handleTextEditSave = (
    id: string,
    text: string,
    fontSize: number,
    width: number,
    height: number
  ) => {
    setElements((prev) =>
      prev.map((el) =>
        el.id === id ? { ...el, text, fontSize, width, height } : el
      )
    );
    if (textEditingIdRef.current === id) {
      textEditingIdRef.current = null;
      setTextEditingId(null);
      setTextEditingPos(null);
      setTextEditingScreenPos(null);
      setDraggingTextId(null);
      setResizingTextId(null);
    }
  };

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const eraserBtnRef = useRef<HTMLButtonElement>(null);

  const TOOL_ITEMS: Array<{ id: Tool; icon: React.ElementType; label: string }> = [
    { id: 'select', icon: Move, label: 'Select & Move' },
    { id: 'pen', icon: Pen, label: 'Pen' },
    { id: 'line', icon: Minus, label: 'Line' },
    { id: 'rect', icon: Square, label: 'Rectangle' },
    { id: 'circle', icon: Circle, label: 'Circle' },
    { id: 'text', icon: Type, label: 'Text' },
    { id: 'eraser', icon: Eraser, label: 'Eraser' },
  ];
  // Handle text box dragging
  useEffect(() => {
    if (!draggingTextId || !draggingOffset || !textEditingId) return;
    const handleMove = (e: MouseEvent) => {
      const c = fgCanvasRef.current;
      if (!c) return;
      const r = c.getBoundingClientRect();
      const scaleX = c.width / r.width;
      const scaleY = c.height / r.height;
      const newScreenX = e.clientX - draggingOffset.x;
      const newScreenY = e.clientY - draggingOffset.y;
      const newCanvasX = (newScreenX - r.left) * scaleX;
      const newCanvasY = (newScreenY - r.top) * scaleY;
      setTextEditingScreenPos({ x: newScreenX, y: newScreenY });
      setTextEditingPos({ x: newCanvasX, y: newCanvasY });
      setElements((prev) =>
        prev.map((el) =>
          el.id === textEditingId
            ? { ...el, x1: newCanvasX, y1: newCanvasY }
            : el
        )
      );
    };
    const handleUp = () => {
      setDraggingTextId(null);
      setDraggingOffset(null);
    };
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleUp);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };
  }, [draggingTextId, draggingOffset, textEditingId]);
  // Handle text box resizing
  useEffect(() => {
    if (!resizingTextId || !textEditingId) return;
    const handleMove = (e: MouseEvent) => {
      const c = fgCanvasRef.current;
      if (!c) return;
      const r = c.getBoundingClientRect();
      const scaleX = c.width / r.width;
      const scaleY = c.height / r.height;
      const newX = (e.clientX - r.left) * scaleX;
      const newY = (e.clientY - r.top) * scaleY;
      if (textEditingPos) {
        const newW = Math.max(MIN_TEXT_WIDTH, newX - textEditingPos.x);
        const newH = Math.max(MIN_TEXT_HEIGHT, newY - textEditingPos.y);
        setTextEditWidth(newW);
        setTextEditHeight(newH);
      }
    };
    const handleUp = () => {
      setResizingTextId(null);
    };
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleUp);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };
  }, [resizingTextId, textEditingId, textEditingPos]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        setElements((prev) => prev.filter((el) => el.id !== selectedId));
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (showStrokeSize && eraserBtnRef.current && !eraserBtnRef.current.contains(e.target as Node)) {
        setShowStrokeSize(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showStrokeSize]);

  return (
    <div className="flex h-screen flex-col bg-slate-50 dark:bg-slate-950">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold"
          />
          <select
            value={meetingId}
            onChange={(e) => setMeetingId(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs max-w-[160px]"
          >
            <option value="">Standalone Board</option>
            {meetings.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {TOOL_ITEMS.map((item) => {
            const Icon = item.icon;
            const isSelected = tool === item.id;
            return (
              <div key={item.id} className="relative">
                <button
                  ref={item.id === 'eraser' ? eraserBtnRef : undefined}
                  onClick={() => {
                    setTool(item.id as Tool);
                    setShowStrokeSize(item.id === 'pen' || item.id === 'eraser');
                  }}
                  title={item.label}
                  className={`rounded-lg p-1.5 transition-colors ${
                    isSelected
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
                {isSelected && (item.id === 'pen' || item.id === 'eraser') && showStrokeSize && (
                  <div
                    onMouseDown={(e) => e.stopPropagation()}
                    className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 shadow-lg"
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mb-1">
                      <span>Stroke size</span>
                      <span className="font-mono text-indigo-600 dark:text-indigo-400">{strokeSize}px</span>
                    </div>
                    <div
                      className="flex items-center gap-1.5 mb-1"
                      style={{ height: `${strokeSize}px` }}
                    >
                      <div
                        className="rounded-full border border-slate-300 dark:border-slate-600 bg-white shadow-sm"
                        style={{
                          width: `${Math.max(20, strokeSize)}px`,
                          height: `${Math.max(20, strokeSize)}px`,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={strokeSize}
                      onChange={(e) => setStrokeSize(Number(e.target.value))}
                      className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                  </div>
                )}
              </div>
            );
          })}

          <div className="mx-1.5 h-5 w-px bg-slate-200 dark:bg-slate-700" />

          {COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className={`h-5 w-5 rounded-full border-2 transition-transform ${
                color === c ? 'border-indigo-500 scale-110' : 'border-transparent'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}

          <input
            type="range"
            min={1}
            max={12}
            value={lineWidth}
            onChange={(e) => setLineWidth(Number(e.target.value))}
            className="w-16 ml-1"
            title="Stroke width"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleUndo}
            title="Undo"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleRedo}
            title="Redo"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setBackground(background === 'grid' ? 'blank' : 'grid')}
            title="Toggle Grid"
            className={`rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 ${
              background === 'grid' ? 'bg-indigo-50 text-indigo-600' : ''
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleClearAll}
            title="Clear Canvas"
            className="rounded-lg border border-rose-500/50 bg-rose-50/50 p-1.5 text-rose-600 hover:bg-rose-200/80 hover:text-rose-900 transition-all"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleExportPng}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" /> PNG
          </button>
          <button
            onClick={handlePrintPdf}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium"
          >
            PDF
          </button>
          <button
            onClick={handleSaveBoard}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
        </div>
      </div>

      {(tool === 'select' || selectedId) && (
        <div className="bg-indigo-100 dark:bg-indigo-900/40 px-4 py-1 text-xs text-indigo-700 dark:text-indigo-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Move className="h-3.5 w-3.5" />
            {selectedId
              ? 'Shape selected — drag to move, drag white square handles to resize, or press Delete.'
              : 'Move & Resize active — tap any shape or text to move it, or drag the white square handles to resize.'}
          </span>
          {selectedId && (
            <button
              onClick={() => {
                setElements((prev) => prev.filter((el) => el.id !== selectedId));
                setSelectedId(null);
              }}
              className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700"
            >
              Delete Selected
            </button>
          )}
        </div>
      )}
      {tool === 'text' && (
        <div className="bg-indigo-100 dark:bg-indigo-900/40 px-4 py-1 text-xs text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
          <Type className="h-3.5 w-3.5" />
          Text tool active — click anywhere on the board to add a text box. Click an existing box to edit it.
        </div>
      )}
      {status && (
        <div className="bg-indigo-50 dark:bg-indigo-950/40 px-4 py-1 text-xs text-indigo-700 dark:text-indigo-300">
          {status}
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {savedBoards.length > 0 && (
          <aside className="hidden lg:block w-52 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 overflow-y-auto">
            <div className="text-[11px] font-semibold uppercase text-slate-500 mb-2">
              Saved Boards
            </div>
            <div className="space-y-1">
              {savedBoards.map((b) => (
                <button
                  key={b.id}
                  onClick={() => {
                    setBoardId(b.id);
                    setTitle(b.title);
                    setBackground(b.background);
                    setMeetingId(b.meetingId || '');
                    setElements(JSON.parse(b.elementsJson || '[]'));
                    setDraft(null);
                  }}
                  className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 truncate"
                >
                  {b.title}
                </button>
              ))}
            </div>
          </aside>
        )}

        <div className="flex-1 relative overflow-hidden bg-slate-100 dark:bg-slate-900">
          <canvas
            ref={bgCanvasRef}
            width={1280}
            height={760}
            className="absolute inset-0 w-full h-full bg-white pointer-events-none"
          />
          <canvas
            ref={fgCanvasRef}
            width={1280}
            height={760}
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={handlePointerUp}
            onDoubleClick={() => setTextEditingId(null)}
            className="absolute inset-0 w-full h-full cursor-crosshair"
            style={{ cursor: tool === 'text' ? 'crosshair' : 'crosshair' }}
          />
          {textEditingId && textEditingPos && (
            <div
              className="absolute z-40 select-none"
              style={{
                left: `${(textEditingPos.x / 1280) * 100}%`,
                top: `${(textEditingPos.y / 760) * 100}%`,
                width: textEditWidth,
                minHeight: textEditHeight,
              }}
            >
              {/* Border box (always light on white whiteboard canvas) */}
              <div
                className="relative flex flex-col rounded-lg border-2 border-indigo-500 bg-white shadow-lg overflow-hidden"
                style={{
                  width: textEditWidth,
                  minHeight: textEditHeight,
                  boxSizing: 'border-box',
                }}
              >
                {/* Drag header */}
                <div
                  className="flex items-center justify-between px-2 py-1 bg-indigo-50 border-b border-indigo-100 cursor-move select-none shrink-0"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const c = fgCanvasRef.current;
                    const r = c?.getBoundingClientRect();
                    const screenX = r ? r.left + (textEditingPos.x / 1280) * r.width : e.clientX;
                    const screenY = r ? r.top + (textEditingPos.y / 760) * r.height : e.clientY;
                    setDraggingTextId(textEditingId);
                    setDraggingOffset({
                      x: e.clientX - screenX,
                      y: e.clientY - screenY,
                    });
                  }}
                >
                  <span className="text-[10px] font-semibold text-indigo-700">
                    Text Box
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setTextEditFontSize((s) => Math.max(12, s - 2));
                      }}
                      className="w-5 h-5 rounded bg-white border border-slate-300 text-slate-700 text-[10px] flex items-center justify-center hover:bg-slate-100"
                    >
                      −
                    </button>
                    <span className="text-[10px] font-mono text-indigo-700 w-8 text-center">
                      {textEditFontSize}px
                    </span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setTextEditFontSize((s) => Math.min(72, s + 2));
                      }}
                      className="w-5 h-5 rounded bg-white border border-slate-300 text-slate-700 text-[10px] flex items-center justify-center hover:bg-slate-100"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        const val = (elements.find((el) => el.id === textEditingId)?.text || '').trim();
                        if (val) {
                          handleTextEditSave(textEditingId, val, textEditFontSize, textEditWidth, textEditHeight);
                        } else {
                          setElements((prev) => prev.filter((el) => el.id !== textEditingId));
                          textEditingIdRef.current = null;
                          setTextEditingId(null);
                          setTextEditingPos(null);
                        }
                      }}
                      className="ml-1 px-1.5 h-5 rounded bg-indigo-600 text-white text-[10px] font-semibold hover:bg-indigo-700"
                    >
                      Done
                    </button>
                  </div>
                </div>

                {/* Editable textarea */}
                <textarea
                  ref={textareaRef}
                  autoFocus
                  value={elements.find((el) => el.id === textEditingId)?.text || ''}
                  className="w-full flex-1 p-2 resize-none outline-none font-sans bg-white border-0"
                  style={{
                    fontSize: `${textEditFontSize}px`,
                    lineHeight: '1.25',
                    color,
                    minHeight: `${Math.max(40, textEditHeight - 30)}px`,
                  }}
                  placeholder="Type here... (Enter to save, Shift+Enter for newline)"
                  onChange={(e) => {
                    const val = e.target.value;
                    setElements((prev) =>
                      prev.map((el) =>
                        el.id === textEditingId ? { ...el, text: val } : el
                      )
                    );
                    const ta = e.target as HTMLTextAreaElement;
                    ta.style.height = 'auto';
                    const neededHeight = Math.max(MIN_TEXT_HEIGHT, ta.scrollHeight + 30);
                    ta.style.height = `${ta.scrollHeight}px`;
                    setTextEditHeight(neededHeight);
                  }}
                  onBlur={(e) => {
                    if (draggingTextId || resizingTextId) return;
                    // Only close if no newer text box was opened in the meantime
                    const targetId = textEditingId;
                    if (textEditingIdRef.current !== targetId) return;
                    const val = e.currentTarget.value.trim();
                    if (val) {
                      handleTextEditSave(
                        targetId,
                        val,
                        textEditFontSize,
                        textEditWidth,
                        textEditHeight
                      );
                    } else {
                      setElements((prev) => prev.filter((el) => el.id !== targetId));
                      textEditingIdRef.current = null;
                      setTextEditingId(null);
                      setTextEditingPos(null);
                      setTextEditingScreenPos(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      const val = e.currentTarget.value.trim();
                      if (val) {
                        handleTextEditSave(
                          textEditingId,
                          val,
                          textEditFontSize,
                          textEditWidth,
                          textEditHeight
                        );
                      } else {
                        setElements((prev) => prev.filter((el) => el.id !== textEditingId));
                        textEditingIdRef.current = null;
                        setTextEditingId(null);
                        setTextEditingPos(null);
                        setTextEditingScreenPos(null);
                      }
                    }
                    if (e.key === 'Escape') {
                      const current = elements.find((el) => el.id === textEditingId);
                      if (!current?.text?.trim()) {
                        setElements((prev) => prev.filter((el) => el.id !== textEditingId));
                      }
                      textEditingIdRef.current = null;
                      setTextEditingId(null);
                      setTextEditingPos(null);
                      setTextEditingScreenPos(null);
                      setDraggingTextId(null);
                      setResizingTextId(null);
                    }
                  }}
                />

                {/* Resize handle bottom-right */}
                <div
                  className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-indigo-500 rounded-tl cursor-se-resize"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setResizingTextId(textEditingId);
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
