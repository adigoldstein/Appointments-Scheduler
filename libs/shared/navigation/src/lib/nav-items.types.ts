export interface NavItem {
  readonly label: string;
  /** Relative to the role's area URL (`/admin`, `/provider`, `/client`); '' is the area's home. */
  readonly path: string;
}
