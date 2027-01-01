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
  MousePointer,
  Triangle,
  ArrowUpRight,
  FolderOpen,
  Printer,
  PaintBucket,
} from 'lucide-react';
import { WhiteboardRecord } from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';

type Tool =
  | 'select'
  | 'pen'
  | 'eraser'
  | 'text'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'triangle';

interface DrawElement {
  id: string;
  tool: Tool;
  color: string;
  lineWidth: number;
  filled?: boolean;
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

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'start' | 'end';

// Classic 2-row Windows Paint palette (16 swatches)
const PAINT_PALETTE = [
  '#000000',
  '#7f7f7f',
  '#880015',
  '#ed1c24',
  '#ff7f27',
  '#fff200',
  '#22b14c',
  '#00a2e8',
  '#ffffff',
  '#c3c3c3',
  '#b97a57',
  '#ffaec9',
  '#ffc90e',
  '#efe4b0',
  '#b5e61d',
  '#3f48cc',
];

const PEN_SIZES = [2, 4, 8, 14];
const ERASER_SIZES = [12, 20, 32, 48];
const DEFAULT_TEXT_FONT_SIZE = 24;
const DEFAULT_TEXT_WIDTH = 340;
const DEFAULT_TEXT_HEIGHT = 110;
const MIN_TEXT_WIDTH = 160;
const MIN_TEXT_HEIGHT = 70;

function isShapeTool(tool: Tool): boolean {
  return (
    tool === 'line' ||
    tool === 'arrow' ||
    tool === 'rect' ||
    tool === 'circle' ||
    tool === 'triangle'
  );
}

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

function getElementBounds(el: DrawElement): { x: number; y: number; w: number; h: number } | null {
  if (el.tool === 'text' && el.x1 !== undefined && el.y1 !== undefined) {
    return {
      x: el.x1,
      y: el.y1,
      w: el.width ?? DEFAULT_TEXT_WIDTH,
      h: el.height ?? DEFAULT_TEXT_HEIGHT,
    };
  }
  if (
    (el.tool === 'rect' || el.tool === 'circle' || el.tool === 'triangle' || el.tool === 'line' || el.tool === 'arrow') &&
    el.x1 !== undefined &&
    el.y1 !== undefined &&
    el.x2 !== undefined &&
    el.y2 !== undefined
  ) {
    const minX = Math.min(el.x1, el.x2);
    const minY = Math.min(el.y1, el.y2);
    const maxX = Math.max(el.x1, el.x2);
    const maxY = Math.max(el.y1, el.y2);
    return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
  }
  if ((el.tool === 'pen' || el.tool === 'eraser') && el.points && el.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of el.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
  }
  return null;
}

function pointNearSegment(
  p: { x: number; y: number },
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  tolerance = 10
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - x1, p.y - y1) <= tolerance;
  const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / lenSq));
  return Math.hypot(p.x - (x1 + t * dx), p.y - (y1 + t * dy)) <= tolerance;
}

function hitTestElement(el: DrawElement, pt: { x: number; y: number }, includePen: boolean): boolean {
  if (el.tool === 'line' || el.tool === 'arrow') {
    if (el.x1 === undefined || el.y1 === undefined || el.x2 === undefined || el.y2 === undefined) {
      return false;
    }
    return pointNearSegment(pt, el.x1, el.y1, el.x2, el.y2, 10);
  }
  if (el.tool === 'rect' || el.tool === 'circle' || el.tool === 'triangle' || el.tool === 'text') {
    const b = getElementBounds(el);
    if (!b) return false;
    return pt.x >= b.x - 6 && pt.x <= b.x + b.w + 6 && pt.y >= b.y - 6 && pt.y <= b.y + b.h + 6;
  }
  if (includePen && el.tool === 'pen' && el.points?.length) {
    return el.points.some((sp) => Math.hypot(sp.x - pt.x, sp.y - pt.y) <= 10);
  }
  return false;
}

function drawElementOnCanvas(ctx: CanvasRenderingContext2D, el: DrawElement) {
  ctx.save();
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineWidth = el.lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.tool === 'eraser' && el.points && el.points.length > 0) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.moveTo(el.points[0].x, el.points[0].y);
    for (let i = 1; i < el.points.length; i++) {
      ctx.lineTo(el.points[i].x, el.points[i].y);
    }
    ctx.stroke();
  } else if (el.tool === 'pen' && el.points && el.points.length > 0) {
    ctx.beginPath();
    if (el.points.length === 1) {
      ctx.arc(el.points[0].x, el.points[0].y, el.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let i = 1; i < el.points.length; i++) {
        ctx.lineTo(el.points[i].x, el.points[i].y);
      }
      ctx.stroke();
    }
  } else if (el.tool === 'line' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
    ctx.beginPath();
    ctx.moveTo(el.x1, el.y1);
    ctx.lineTo(el.x2, el.y2);
    ctx.stroke();
  } else if (el.tool === 'arrow' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
    const headLen = Math.max(12, el.lineWidth * 3.5);
    const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
    ctx.beginPath();
    ctx.moveTo(el.x1, el.y1);
    ctx.lineTo(el.x2, el.y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(el.x2, el.y2);
    ctx.lineTo(
      el.x2 - headLen * Math.cos(angle - Math.PI / 6),
      el.y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      el.x2 - headLen * Math.cos(angle + Math.PI / 6),
      el.y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
  } else if (el.tool === 'rect' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
    const x = Math.min(el.x1, el.x2);
    const y = Math.min(el.y1, el.y2);
    const w = Math.abs(el.x2 - el.x1);
    const h = Math.abs(el.y2 - el.y1);
    if (el.filled) {
      ctx.fillRect(x, y, w, h);
    } else {
      ctx.strokeRect(x, y, w, h);
    }
  } else if (el.tool === 'circle' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
    const cx = (el.x1 + el.x2) / 2;
    const cy = (el.y1 + el.y2) / 2;
    const rx = Math.max(1, Math.abs(el.x2 - el.x1) / 2);
    const ry = Math.max(1, Math.abs(el.y2 - el.y1) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    if (el.filled) {
      ctx.fill();
    } else {
      ctx.stroke();
    }
  } else if (el.tool === 'triangle' && el.x1 !== undefined && el.y1 !== undefined && el.x2 !== undefined && el.y2 !== undefined) {
    const minX = Math.min(el.x1, el.x2);
    const maxX = Math.max(el.x1, el.x2);
    const minY = Math.min(el.y1, el.y2);
    const maxY = Math.max(el.y1, el.y2);
    const midX = (minX + maxX) / 2;
    ctx.beginPath();
    ctx.moveTo(midX, minY);
    ctx.lineTo(maxX, maxY);
    ctx.lineTo(minX, maxY);
    ctx.closePath();
    if (el.filled) {
      ctx.fill();
    } else {
      ctx.stroke();
    }
  } else if (el.tool === 'text' && el.x1 !== undefined && el.y1 !== undefined && el.text) {
    const fs = el.fontSize ?? DEFAULT_TEXT_FONT_SIZE;
    const boxW = el.width ?? DEFAULT_TEXT_WIDTH;
    ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    const lines = wrapCanvasLines(ctx, el.text, Math.max(80, boxW - 16));
    lines.forEach((line, idx) => {
      ctx.fillText(line, el.x1! + 8, el.y1! + 8 + idx * (fs * 1.3));
    });
  }

  ctx.restore();
}

export const WhiteboardPage: React.FC = () => {
  const fgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#000000');
  const [lineWidth, setLineWidth] = useState(4);
  const [eraserSize, setEraserSize] = useState(20);
  const [filledShape, setFilledShape] = useState(false);
  const [background, setBackground] = useState<'grid' | 'blank'>('blank');
  const [title, setTitle] = useState('Lecture Whiteboard');
  const [boardId, setBoardId] = useState<string | undefined>(undefined);

  const [elements, setElements] = useState<DrawElement[]>([]);
  const [redoStack, setRedoStack] = useState<DrawElement[]>([]);
  const [draft, setDraft] = useState<DrawElement | null>(null);

  // MS Paint active selection/shape bounding box
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [resizing, setResizing] = useState<{ id: string; handle: ResizeHandle } | null>(null);

  // Text tool overlay
  const [textEditingId, setTextEditingId] = useState<string | null>(null);
  const [textEditingPos, setTextEditingPos] = useState<{ x: number; y: number } | null>(null);
  const [textEditingScreenPos, setTextEditingScreenPos] = useState<{ x: number; y: number } | null>(null);
  const [textEditFontSize, setTextEditFontSize] = useState(DEFAULT_TEXT_FONT_SIZE);
  const [textEditWidth, setTextEditWidth] = useState(DEFAULT_TEXT_WIDTH);
  const [textEditHeight, setTextEditHeight] = useState(DEFAULT_TEXT_HEIGHT);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const [savedBoards, setSavedBoards] = useState<WhiteboardRecord[]>([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [savingBoard, setSavingBoard] = useState(false);
  const [loadingBoards, setLoadingBoards] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  // RTDB live whiteboard sync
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

  const fetchSavedBoards = useCallback(async () => {
    setLoadingBoards(true);
    try {
      const res = await apiRequest<{ whiteboards: WhiteboardRecord[] }>('/whiteboards');
      setSavedBoards(res.whiteboards);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to load saved boards.');
      setTimeout(() => setStatus(null), 3000);
    } finally {
      setLoadingBoards(false);
    }
  }, []);

  useEffect(() => {
    fetchSavedBoards();
  }, [fetchSavedBoards]);

  // Draw background (blank / grid) on bgCanvasRef so eraser never touches grid lines
  useEffect(() => {
    const bgCanvas = bgCanvasRef.current;
    if (!bgCanvas) return;
    const ctx = bgCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
    if (background === 'grid') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let x = 0; x < bgCanvas.width; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, bgCanvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < bgCanvas.height; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(bgCanvas.width, y);
        ctx.stroke();
      }
    }
  }, [background]);

  // Render foreground elements + MS Paint dashed bounding box
  const redraw = useCallback(() => {
    const canvas = fgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const all = draft ? [...elements, draft] : elements;
    for (const el of all) {
      drawElementOnCanvas(ctx, el);
    }

    if (activeId) {
      const sel = elements.find((el) => el.id === activeId);
      if (sel) {
        ctx.save();
        ctx.strokeStyle = '#2563eb';
        ctx.fillStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);

        if ((sel.tool === 'line' || sel.tool === 'arrow') && sel.x1 !== undefined && sel.y1 !== undefined && sel.x2 !== undefined && sel.y2 !== undefined) {
          ctx.beginPath();
          ctx.moveTo(sel.x1, sel.y1);
          ctx.lineTo(sel.x2, sel.y2);
          ctx.stroke();
          ctx.setLineDash([]);
          for (const hp of [
            { x: sel.x1, y: sel.y1 },
            { x: sel.x2, y: sel.y2 },
          ]) {
            ctx.fillRect(hp.x - 4, hp.y - 4, 8, 8);
            ctx.strokeRect(hp.x - 4, hp.y - 4, 8, 8);
          }
        } else {
          const b = getElementBounds(sel);
          if (b) {
            ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
            ctx.setLineDash([]);
            const minX = b.x - 4;
            const maxX = b.x + b.w + 4;
            const midX = (minX + maxX) / 2;
            const minY = b.y - 4;
            const maxY = b.y + b.h + 4;
            const midY = (minY + maxY) / 2;
            const handles = [
              { x: minX, y: minY },
              { x: midX, y: minY },
              { x: maxX, y: minY },
              { x: maxX, y: midY },
              { x: maxX, y: maxY },
              { x: midX, y: maxY },
              { x: minX, y: maxY },
              { x: minX, y: midY },
            ];
            for (const hp of handles) {
              ctx.fillRect(hp.x - 4, hp.y - 4, 8, 8);
              ctx.strokeRect(hp.x - 4, hp.y - 4, 8, 8);
            }
          }
        }
        ctx.restore();
      }
    }
  }, [elements, draft, activeId]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  const getCoords = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = fgCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }, []);

  const commitActiveText = useCallback(() => {
    if (!textEditingId) return;
    setElements((prev) =>
      prev.filter((el) => el.id !== textEditingId || (el.text || '').trim().length > 0)
    );
    setTextEditingId(null);
    setTextEditingPos(null);
    setTextEditingScreenPos(null);
  }, [textEditingId]);

  const getResizeHandleAt = (sel: DrawElement, pt: { x: number; y: number }): ResizeHandle | null => {
    const near = (hx: number, hy: number) => Math.hypot(pt.x - hx, pt.y - hy) <= 10;
    if ((sel.tool === 'line' || sel.tool === 'arrow') && sel.x1 !== undefined && sel.y1 !== undefined && sel.x2 !== undefined && sel.y2 !== undefined) {
      if (near(sel.x1, sel.y1)) return 'start';
      if (near(sel.x2, sel.y2)) return 'end';
      return null;
    }
    const b = getElementBounds(sel);
    if (!b) return null;
    const minX = b.x - 4;
    const maxX = b.x + b.w + 4;
    const midX = (minX + maxX) / 2;
    const minY = b.y - 4;
    const maxY = b.y + b.h + 4;
    const midY = (minY + maxY) / 2;
    if (near(minX, minY)) return 'nw';
    if (near(midX, minY)) return 'n';
    if (near(maxX, minY)) return 'ne';
    if (near(maxX, midY)) return 'e';
    if (near(maxX, maxY)) return 'se';
    if (near(midX, maxY)) return 's';
    if (near(minX, maxY)) return 'sw';
    if (near(minX, midY)) return 'w';
    return null;
  };

  const handlePointerDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = fgCanvasRef.current;
      if (!canvas) return;
      if (textEditingId) commitActiveText();

      const pt = getCoords(e);

      // 1. MS Paint rule: if an active bounding box is open, check its resize handles or interior FIRST
      if (activeId) {
        const sel = elements.find((el) => el.id === activeId);
        if (sel) {
          const handle = getResizeHandleAt(sel, pt);
          if (handle) {
            setResizing({ id: sel.id, handle });
            return;
          }
          if (hitTestElement(sel, pt, true)) {
            setDraggingId(sel.id);
            const refX = sel.x1 ?? sel.points?.[0]?.x ?? 0;
            const refY = sel.y1 ?? sel.points?.[0]?.y ?? 0;
            setDragOffset({ x: pt.x - refX, y: pt.y - refY });
            return;
          }
        }
        // Clicked outside the active bounding box -> commit it!
        setActiveId(null);
      }

      // 2. Select tool: pick any existing element
      if (tool === 'select') {
        const hit = [...elements].reverse().find((el) => hitTestElement(el, pt, true));
        if (hit) {
          setActiveId(hit.id);
          setDraggingId(hit.id);
          const refX = hit.x1 ?? hit.points?.[0]?.x ?? 0;
          const refY = hit.y1 ?? hit.points?.[0]?.y ?? 0;
          setDragOffset({ x: pt.x - refX, y: pt.y - refY });
        }
        return;
      }

      // 3. Text tool
      if (tool === 'text') {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const existingText = [...elements]
          .filter((el) => el.tool === 'text')
          .reverse()
          .find((el) => hitTestElement(el, pt, false));

        if (existingText && existingText.x1 !== undefined && existingText.y1 !== undefined) {
          setTextEditingId(existingText.id);
          setTextEditingPos({ x: existingText.x1, y: existingText.y1 });
          setTextEditingScreenPos({
            x: rect.left + existingText.x1 / scaleX,
            y: rect.top + existingText.y1 / scaleY,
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

      // 4. Pen, Eraser, or Shape: always start drawing cleanly (even over existing shapes)
      setDraft({
        id: crypto.randomUUID(),
        tool,
        color,
        lineWidth: tool === 'eraser' ? eraserSize : lineWidth,
        filled: isShapeTool(tool) ? filledShape : false,
        points: tool === 'pen' || tool === 'eraser' ? [pt] : undefined,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      });
    },
    [
      activeId,
      color,
      commitActiveText,
      elements,
      eraserSize,
      filledShape,
      getCoords,
      lineWidth,
      textEditingId,
      tool,
    ]
  );

  const handlePointerMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const pt = getCoords(e);

      if (resizing) {
        setElements((prev) =>
          prev.map((el) => {
            if (el.id !== resizing.id) return el;
            if (el.tool === 'line' || el.tool === 'arrow') {
              if (resizing.handle === 'start') return { ...el, x1: pt.x, y1: pt.y };
              if (resizing.handle === 'end') return { ...el, x2: pt.x, y2: pt.y };
              return el;
            }
            if (el.tool === 'text' && el.x1 !== undefined && el.y1 !== undefined) {
              const curW = el.width ?? DEFAULT_TEXT_WIDTH;
              const curH = el.height ?? DEFAULT_TEXT_HEIGHT;
              let nx = el.x1;
              let ny = el.y1;
              let nw = curW;
              let nh = curH;
              if (resizing.handle.includes('e')) nw = Math.max(MIN_TEXT_WIDTH, pt.x - el.x1);
              if (resizing.handle.includes('s')) nh = Math.max(MIN_TEXT_HEIGHT, pt.y - el.y1);
              if (resizing.handle.includes('w')) {
                nw = Math.max(MIN_TEXT_WIDTH, el.x1 + curW - pt.x);
                nx = el.x1 + curW - nw;
              }
              if (resizing.handle.includes('n')) {
                nh = Math.max(MIN_TEXT_HEIGHT, el.y1 + curH - pt.y);
                ny = el.y1 + curH - nh;
              }
              return { ...el, x1: nx, y1: ny, width: nw, height: nh };
            }
            if (
              el.x1 !== undefined &&
              el.y1 !== undefined &&
              el.x2 !== undefined &&
              el.y2 !== undefined
            ) {
              let minX = Math.min(el.x1, el.x2);
              let maxX = Math.max(el.x1, el.x2);
              let minY = Math.min(el.y1, el.y2);
              let maxY = Math.max(el.y1, el.y2);
              if (resizing.handle.includes('w')) minX = pt.x;
              if (resizing.handle.includes('e')) maxX = pt.x;
              if (resizing.handle.includes('n')) minY = pt.y;
              if (resizing.handle.includes('s')) maxY = pt.y;
              return { ...el, x1: minX, y1: minY, x2: maxX, y2: maxY };
            }
            return el;
          })
        );
        return;
      }

      if (draggingId && dragOffset) {
        setElements((prev) =>
          prev.map((el) => {
            if (el.id !== draggingId) return el;
            const dx = pt.x - dragOffset.x - (el.x1 ?? el.points?.[0]?.x ?? 0);
            const dy = pt.y - dragOffset.y - (el.y1 ?? el.points?.[0]?.y ?? 0);
            return {
              ...el,
              x1: el.x1 !== undefined ? el.x1 + dx : undefined,
              y1: el.y1 !== undefined ? el.y1 + dy : undefined,
              x2: el.x2 !== undefined ? el.x2 + dx : undefined,
              y2: el.y2 !== undefined ? el.y2 + dy : undefined,
              points: el.points ? el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) : undefined,
            };
          })
        );
        return;
      }

      if (!draft) return;
      if (draft.tool === 'pen' || draft.tool === 'eraser') {
        setDraft({ ...draft, points: [...(draft.points || []), pt] });
      } else {
        setDraft({ ...draft, x2: pt.x, y2: pt.y });
      }
    },
    [dragOffset, draggingId, draft, getCoords, resizing]
  );

  const handlePointerUp = useCallback(() => {
    if (resizing) {
      setResizing(null);
      return;
    }
    if (draggingId) {
      setDraggingId(null);
      setDragOffset(null);
      return;
    }
    if (!draft) return;

    if (
      isShapeTool(draft.tool) &&
      draft.x1 !== undefined &&
      draft.y1 !== undefined &&
      draft.x2 !== undefined &&
      draft.y2 !== undefined &&
      Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) < 4
    ) {
      // Ignore tiny accidental 0px clicks when shape tool is selected
      setDraft(null);
      return;
    }

    setElements((prev) => [...prev, draft]);
    setRedoStack([]);
    // MS Paint: newly drawn shape stays in an adjustable dashed box until you click outside
    if (isShapeTool(draft.tool)) {
      setActiveId(draft.id);
    }
    setDraft(null);
  }, [draft, draggingId, resizing]);

  const handleUndo = useCallback(() => {
    if (elements.length === 0) return;
    const last = elements[elements.length - 1];
    if (last.id === activeId) setActiveId(null);
    setElements(elements.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);
  }, [activeId, elements]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack(redoStack.slice(0, -1));
    setElements((prev) => [...prev, next]);
  }, [redoStack]);

  const handleDeleteActive = useCallback(() => {
    if (!activeId) return;
    setElements((prev) => prev.filter((el) => el.id !== activeId));
    setActiveId(null);
  }, [activeId]);

  const handleClearAll = useCallback(() => {
    setElements([]);
    setRedoStack([]);
    setDraft(null);
    setActiveId(null);
    setStatus('Canvas cleared.');
    setTimeout(() => setStatus(null), 2000);
  }, []);

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Y, Delete, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (textEditingId) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && activeId) {
        e.preventDefault();
        handleDeleteActive();
      } else if (e.key === 'Escape' && activeId) {
        setActiveId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeId, handleDeleteActive, handleRedo, handleUndo, textEditingId]);

  // Live update active shape color / size / fill just like MS Paint
  const handleSelectColor = (nextColor: string) => {
    setColor(nextColor);
    if (activeId) {
      setElements((prev) =>
        prev.map((el) => (el.id === activeId ? { ...el, color: nextColor } : el))
      );
    }
  };

  const handleSelectSize = (nextSize: number) => {
    if (tool === 'eraser') {
      setEraserSize(nextSize);
    } else {
      setLineWidth(nextSize);
      if (activeId) {
        setElements((prev) =>
          prev.map((el) => (el.id === activeId ? { ...el, lineWidth: nextSize } : el))
        );
      }
    }
  };

  const handleToggleFill = () => {
    const next = !filledShape;
    setFilledShape(next);
    if (activeId) {
      setElements((prev) =>
        prev.map((el) =>
          el.id === activeId && isShapeTool(el.tool) ? { ...el, filled: next } : el
        )
      );
    }
  };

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
    setSavingBoard(true);
    try {
      const res = await apiRequest<{ whiteboard: WhiteboardRecord }>('/whiteboards', {
        method: 'POST',
        body: JSON.stringify({
          id: boardId,
          title: title.trim() || 'Lecture Whiteboard',
          background,
          elementsJson: JSON.stringify(elements),
        }),
      });
      setBoardId(res.whiteboard.id);
      setSavedBoards((prev) => [
        res.whiteboard,
        ...prev.filter((b) => b.id !== res.whiteboard.id),
      ]);
      setStatus('Whiteboard saved.');
      setTimeout(() => setStatus(null), 2000);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Save failed.');
      setTimeout(() => setStatus(null), 3000);
    } finally {
      setSavingBoard(false);
    }
  };

  const handleDeleteSavedBoard = async (id: string) => {
    try {
      await apiRequest(`/whiteboards/${id}`, { method: 'DELETE' });
      setSavedBoards((prev) => prev.filter((b) => b.id !== id));
      if (boardId === id) setBoardId(undefined);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Delete failed.');
      setTimeout(() => setStatus(null), 3000);
    }
  };

  useEffect(() => {
    if (textEditingId && textAreaRef.current) {
      textAreaRef.current.focus();
    }
  }, [textEditingId]);

  const activeTextEl = textEditingId ? elements.find((el) => el.id === textEditingId) : null;
  const activeSizes = tool === 'eraser' ? ERASER_SIZES : PEN_SIZES;
  const currentSize = tool === 'eraser' ? eraserSize : lineWidth;

  return (
    <div className="flex h-screen flex-col bg-slate-100 dark:bg-slate-950 select-none">
      {/* Windows Paint Top Quick-Access Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-1.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100 w-44"
          />
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <button
            onClick={handleUndo}
            disabled={elements.length === 0}
            title="Undo (Ctrl+Z)"
            className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Y)"
            className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            onClick={handleSaveBoard}
            disabled={savingBoard}
            title="Save Whiteboard"
            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {savingBoard ? 'Saving…' : 'Save'}
          </button>
          <button
            onClick={() => {
              const next = !showSavedDrawer;
              setShowSavedDrawer(next);
              if (next) fetchSavedBoards();
            }}
            title="Open Saved Boards"
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
              showSavedDrawer
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Saved ({savedBoards.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {status && (
            <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              {status}
            </span>
          )}
          {activeId && (
            <button
              onClick={handleDeleteActive}
              title="Delete Selected (Del)"
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Selected
            </button>
          )}
          <button
            onClick={handleExportPng}
            title="Export PNG"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            PNG
          </button>
          <button
            onClick={handlePrintPdf}
            title="Print / Save as PDF"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            onClick={handleClearAll}
            title="Clear Canvas"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Windows Paint Ribbon */}
      <div className="flex flex-wrap items-stretch gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
        {/* Group 1: Tools */}
        <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'select', icon: MousePointer, label: 'Select / Move' },
                { id: 'pen', icon: Pen, label: 'Pencil / Brush' },
                { id: 'eraser', icon: Eraser, label: 'Eraser' },
                { id: 'text', icon: Type, label: 'Text' },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    setTool(t.id);
                    if (t.id !== 'select') setActiveId(null);
                  }}
                  title={t.label}
                  className={`flex flex-col items-center justify-center rounded-lg px-2.5 py-1.5 text-[10px] font-medium transition-colors ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-300 dark:ring-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4 mb-0.5" />
                  <span>{t.id === 'select' ? 'Select' : t.id === 'pen' ? 'Pencil' : t.id === 'eraser' ? 'Eraser' : 'Text'}</span>
                </button>
              );
            })}
          </div>
          <span className="mt-1 text-center text-[10px] text-slate-400">Tools</span>
        </div>

        {/* Group 2: Shapes */}
        <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'line', icon: Minus, label: 'Line' },
                { id: 'arrow', icon: ArrowUpRight, label: 'Arrow' },
                { id: 'rect', icon: Square, label: 'Rectangle' },
                { id: 'circle', icon: Circle, label: 'Oval / Circle' },
                { id: 'triangle', icon: Triangle, label: 'Triangle' },
              ] as const
            ).map((s) => {
              const Icon = s.icon;
              const active = tool === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setTool(s.id);
                    setActiveId(null);
                  }}
                  title={s.label}
                  className={`rounded-lg p-2 transition-colors ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-300 dark:ring-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
            <button
              onClick={handleToggleFill}
              title={filledShape ? 'Filled Shapes: ON' : 'Outline Shapes'}
              className={`ml-1 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors ${
                filledShape
                  ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-300'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <PaintBucket className="h-3.5 w-3.5" />
              <span>{filledShape ? 'Fill' : 'Outline'}</span>
            </button>
          </div>
          <span className="mt-1 text-center text-[10px] text-slate-400">Shapes</span>
        </div>

        {/* Group 3: Size */}
        <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            {activeSizes.map((sz) => (
              <button
                key={sz}
                onClick={() => handleSelectSize(sz)}
                title={`${sz}px`}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  currentSize === sz
                    ? 'bg-indigo-50 ring-1 ring-indigo-300 dark:bg-indigo-950/50 dark:ring-indigo-700'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className="rounded-full bg-slate-800 dark:bg-slate-200 block"
                  style={{
                    width: Math.min(18, Math.max(4, sz)),
                    height: Math.min(18, Math.max(4, sz)),
                  }}
                />
              </button>
            ))}
          </div>
          <span className="mt-1 text-center text-[10px] text-slate-400">
            Size ({currentSize}px)
          </span>
        </div>

        {/* Group 4: Colors (2-row MS Paint Swatches) */}
        <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex flex-col items-center">
              <div
                className="h-7 w-7 rounded-md border border-slate-300 dark:border-slate-600 shadow-inner"
                style={{ backgroundColor: color }}
                title={`Active Color: ${color}`}
              />
            </div>
            <div className="grid grid-cols-8 gap-1">
              {PAINT_PALETTE.map((swatch) => (
                <button
                  key={swatch}
                  onClick={() => handleSelectColor(swatch)}
                  title={swatch}
                  className={`h-4 w-4 rounded-sm border transition-transform ${
                    color.toLowerCase() === swatch.toLowerCase()
                      ? 'border-indigo-600 ring-1 ring-indigo-500 scale-110'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
            <label
              title="Custom Color"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
            >
              +
              <input
                type="color"
                value={color}
                onChange={(e) => handleSelectColor(e.target.value)}
                className="sr-only"
              />
            </label>
          </div>
          <span className="mt-1 text-center text-[10px] text-slate-400">Colors</span>
        </div>

        {/* Group 5: Background */}
        <div className="flex flex-col justify-between">
          <button
            onClick={() => setBackground((b) => (b === 'grid' ? 'blank' : 'grid'))}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              background === 'grid'
                ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-300'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Grid className="h-4 w-4" />
            <span>{background === 'grid' ? 'Grid ON' : 'Gridlines'}</span>
          </button>
          <span className="mt-1 text-center text-[10px] text-slate-400">View</span>
        </div>
      </div>

      {/* Main Workspace: Saved Boards Drawer + Paint Canvas */}
      <div className="flex flex-1 overflow-hidden">
        {showSavedDrawer && (
          <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Saved Whiteboards
              </h3>
              <button
                onClick={() => {
                  setBoardId(undefined);
                  setTitle('Lecture Whiteboard');
                  setElements([]);
                  setRedoStack([]);
                  setDraft(null);
                  setActiveId(null);
                }}
                className="text-[11px] font-medium text-indigo-600 hover:text-indigo-500"
              >
                + New
              </button>
            </div>
            {loadingBoards ? (
              <p className="text-xs text-slate-400">Loading…</p>
            ) : savedBoards.length === 0 ? (
              <p className="text-xs text-slate-400">No saved boards yet.</p>
            ) : (
              <div className="space-y-1">
                {savedBoards.map((b) => (
                  <div
                    key={b.id}
                    className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs ${
                      boardId === b.id
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <button
                      onClick={() => {
                        setBoardId(b.id);
                        setTitle(b.title);
                        setBackground(b.background);
                        setElements(JSON.parse(b.elementsJson || '[]'));
                        setDraft(null);
                        setActiveId(null);
                      }}
                      className="flex-1 text-left font-medium truncate"
                    >
                      {b.title}
                    </button>
                    <button
                      onClick={() => handleDeleteSavedBoard(b.id)}
                      title="Delete"
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}

        <div className="flex-1 overflow-hidden bg-white">
          <div className="relative w-full h-full bg-white overflow-hidden">
            <canvas
              ref={bgCanvasRef}
              width={1280}
              height={760}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />
            <canvas
              ref={fgCanvasRef}
              width={1280}
              height={760}
              onMouseDown={handlePointerDown}
              onMouseMove={handlePointerMove}
              onMouseUp={handlePointerUp}
              onMouseLeave={handlePointerUp}
              className="absolute inset-0 w-full h-full"
              style={{
                cursor:
                  tool === 'select'
                    ? 'default'
                    : tool === 'text'
                    ? 'text'
                    : 'crosshair',
              }}
            />
          </div>
        </div>
      </div>

      {/* Floating MS Paint Text Input Overlay */}
      {textEditingId && textEditingPos && textEditingScreenPos && activeTextEl && (
        <div
          className="fixed z-50 rounded-md border-2 border-dashed border-indigo-500 bg-white/95 shadow-lg p-1.5"
          style={{
            left: Math.max(12, Math.min(textEditingScreenPos.x, window.innerWidth - 360)),
            top: Math.max(12, Math.min(textEditingScreenPos.y, window.innerHeight - 180)),
            width: Math.min(textEditWidth, 380),
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-slate-200 text-[10px]">
            <span className="font-semibold text-slate-600">Text</span>
            <div className="flex items-center gap-1">
              {[18, 24, 32, 42].map((fs) => (
                <button
                  key={fs}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setTextEditFontSize(fs);
                    setElements((prev) =>
                      prev.map((el) => (el.id === textEditingId ? { ...el, fontSize: fs } : el))
                    );
                  }}
                  className={`rounded px-1.5 py-0.5 ${
                    textEditFontSize === fs
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {fs}
                </button>
              ))}
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={commitActiveText}
                className="ml-1 rounded bg-emerald-600 px-2 py-0.5 font-semibold text-white hover:bg-emerald-700"
              >
                Done
              </button>
            </div>
          </div>
          <textarea
            ref={textAreaRef}
            value={activeTextEl.text || ''}
            onChange={(e) => {
              const val = e.target.value;
              setElements((prev) =>
                prev.map((el) =>
                  el.id === textEditingId
                    ? { ...el, text: val, color, fontSize: textEditFontSize }
                    : el
                )
              );
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') commitActiveText();
            }}
            placeholder="Type text here..."
            style={{
              fontSize: Math.min(textEditFontSize, 26),
              color,
              height: Math.max(64, textEditHeight - 36),
            }}
            className="w-full resize-none bg-transparent outline-none font-semibold leading-snug"
          />
        </div>
      )}
    </div>
  );
};
