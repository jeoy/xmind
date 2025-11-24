export interface MindMapData {
  id: string;
  text: string;
  children: MindMapData[];
  isExpanded?: boolean;
  x?: number;
  y?: number;
}

export interface NodePosition {
  x: number;
  y: number;
}

export interface ViewportState {
  x: number;
  y: number;
  scale: number;
}

export interface TreeLayoutNode {
  data: MindMapData;
  x: number;
  y: number;
  depth: number;
  parent: TreeLayoutNode | null;
  children?: TreeLayoutNode[];
}

// Gemini specific types
export interface AIExpansionResult {
  suggestions: string[];
}