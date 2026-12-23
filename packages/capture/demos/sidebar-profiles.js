const { atelier, harbor, lumen } = globalThis.swapuiDemo.projects;
globalThis.swapuiDemo.focus = "[data-sidebar-profile-bar]";

localStorage.setItem(
  "t3code:sidebar-profiles:v1",
  JSON.stringify({
    activeProfileId: null,
    profiles: [
      {
        id: "work",
        name: "Work",
        color: "blue",
        projectKeys: [lumen.key, harbor.key],
      },
      {
        id: "design",
        name: "Design",
        color: "pink",
        projectKeys: [atelier.key],
      },
      {
        id: "side-projects",
        name: "Side projects",
        color: "green",
        projectKeys: [harbor.key],
      },
    ],
  })
);
