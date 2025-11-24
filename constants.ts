import { MindMapData } from './types';

export const INITIAL_DATA: MindMapData[] = [
  {
    id: 'root-1',
    text: 'Central Topic',
    x: 0,
    y: 0,
    children: [
      {
        id: 'c1',
        text: 'Main Branch 1',
        children: [
          { id: 'c1-1', text: 'Subtopic 1', children: [] },
          { id: 'c1-2', text: 'Subtopic 2', children: [] },
        ],
      },
      {
        id: 'c2',
        text: 'Main Branch 2',
        children: [
          { id: 'c2-1', text: 'Idea A', children: [] },
        ],
      },
    ],
    isExpanded: true,
  }
];

export const CANVAS_BG_COLOR = '#f8fafc';
export const NODE_WIDTH = 180;
export const NODE_HEIGHT = 50;