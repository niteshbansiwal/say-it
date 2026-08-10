/**
 * Page registry. One page today; adding another is a route plus an entry here.
 * Nav reads from this list once you have more than one thing worth linking to.
 */
export type AppModule = {
  id: string;
  label: string;
  path: string;
  inNav: boolean;
  enabled: boolean;
  description: string;
};

export const modules: AppModule[] = [
  {
    id: "talk",
    label: "Talk",
    path: "/",
    inNav: false,
    enabled: true,
    description: "The whole app: greeting, questions, marks.",
  },
  // { id: "records", label: "Records", path: "/records", inNav: true, enabled: false,
  //   description: "Browse learners and their answers in the app." },
];

export const navModules = () => modules.filter((m) => m.enabled && m.inNav);
