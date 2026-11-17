import { brainUrl } from './format';

/**
 * The constellation is precomputed by `scripts/build-brain.mjs`: a tf-idf
 * cosine similarity over each session's title + user prose produces the edge
 * list, and a deterministic force simulation produces the coordinates.
 */
export interface ConstellationNode {
  id: string;
  /** Normalised 0..1 layout coordinate. */
  x: number;
  /** Normalised 0..1 layout coordinate. */
  y: number;
  /** Number of connections this chat has. */
  degree: number;
}

export interface ConstellationLink {
  a: string;
  b: string;
  /** Similarity weight, 0..1. */
  w: number;
}

export interface ConstellationGraph {
  generatedAt: string;
  nodes: ConstellationNode[];
  links: ConstellationLink[];
  /** Links that join a DeepSeek chat to a ChatGPT chat. */
  crossProvider: number;
}

let cached: ConstellationGraph | null = null;
let pending: Promise<ConstellationGraph> | null = null;

export const loadConstellation = async (): Promise<ConstellationGraph> => {
  if (cached) return cached;
  if (!pending) {
    pending = fetch(brainUrl('constellation.json'))
      .then(response => {
        if (!response.ok) {
          throw new Error(`Could not load the constellation (${response.status})`);
        }
        return response.json() as Promise<ConstellationGraph>;
      })
      .then(value => {
        cached = value;
        return value;
      })
      .catch(error => {
        pending = null;
        throw error;
      });
  }
  return pending;
};
