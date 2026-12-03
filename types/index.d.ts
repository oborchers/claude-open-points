export type Point = {
  id: string;
  label: string;
  owner: string;
  question: string;
  choices: string[];
  where: string;
  created: string;
  deadline: string | null;
  inProgress: boolean;
};
export type View = { points: Point[]; problem: string | null; notice: string | null; owner: string | null; all: boolean; selected: string | null; page: number };
declare module 'claude-code' {
  interface PluginState {
    'open-points': { view: View };
  }
}
