import { type Decor, screwdriver } from '../workshop';

/** Am Table-PC */
export const tableDecor: Decor = (m, labels, fine, put) => {
  put(-24, 0, 27.6, 0.12, () => screwdriver(m, fine, 0.8), 14, 0.6, 0.25, 0.7, 7.2);
};
