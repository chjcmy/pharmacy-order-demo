export type AnalysisAnswer = { summary: string; nextAction: string };

export interface AnalysisModel {
  explain(
    execute: (name: string) => Promise<unknown>,
    hasEvidence: () => boolean,
  ): Promise<AnalysisAnswer>;
}
