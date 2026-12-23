const { atelier, harbor, lumen } = globalThis.swapuiDemo.projects;

localStorage.setItem(
  "t3code:realm-data:v1",
  JSON.stringify({
    state: {
      realmsEnabled: true,
      virtualFoldersEnabled: true,
      realms: [
        {
          id: "realm_4b7e19c2",
          name: "Work",
          projectKeys: [lumen.key, harbor.key],
        },
        {
          id: "realm_a03d5f68",
          name: "Design",
          projectKeys: [atelier.key],
        },
        {
          id: "realm_c91e2b74",
          name: "Side projects",
          projectKeys: [harbor.key],
        },
      ],
      realmDefaultFolders: [
        {
          id: "folder_7d20f3a1",
          name: "Products",
          icon: "rocket",
          color: "indigo",
          projectKeys: [lumen.key, harbor.key],
        },
        {
          id: "folder_e58c6b09",
          name: "Design system",
          parentFolderId: "folder_7d20f3a1",
          icon: "image",
          color: "pink",
          projectKeys: [atelier.key],
        },
      ],
      realmDefaultProjectOrder: [],
      realmDefaultThreadOverrides: {},
      realmDefaultThreadOrder: [],
    },
    version: 0,
  })
);

localStorage.setItem(
  "t3code:realm-ui-state:v1",
  JSON.stringify({
    activeRealmId: null,
    realmLastThreadByRealmId: {},
    realmCollapsedSections: {},
    realmPaneHeights: {},
  })
);

globalThis.swapuiDemo.focus = '[data-slot="sidebar-inner"]';
