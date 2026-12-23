/** Account's popups, one a setting, as they are in its address: /account?p=email (AccountSettings). */
export const accountPopups = ["avatar", "name", "username", "email", "theme", "password", "data", "delete"] as const;
export type AccountPopup = (typeof accountPopups)[number];
