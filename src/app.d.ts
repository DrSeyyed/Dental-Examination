declare global {
  namespace App {
    interface Locals {
      user: import('#lib/server/auth').PublicUser | null;
    }
  }
}
export {};
