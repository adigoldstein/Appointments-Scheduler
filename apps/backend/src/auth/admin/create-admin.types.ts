export interface CreateAdminInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface CreatedAdmin {
  id: string;
  email: string;
}
