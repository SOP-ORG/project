/**
 * Per-member details that are not translated. Names and roles live in the i18n files under
 * `poweredBy.team.members.<id>`. Leave a field out and its photo or link simply does not appear.
 *
 * - photo: path under `public/`, e.g. 'images/team/m1.jpg' (square, 500x500 or larger).
 * - linkedin / github: full https URL.
 * - email: plain address, rendered as a mailto link.
 */
export interface TeamContact {
  photo?: string;
  linkedin?: string;
  github?: string;
  email?: string;
}

export const TEAM_CONTACTS: Record<string, TeamContact> = {
  m1: {
    photo: 'images/team/m1.jpg',
    linkedin: 'https://www.linkedin.com/in/osama-banihani-/',
    github: 'https://github.com/osamabanihani',
    email: 'osamabanihani124@gmail.com',
  },
  m2: {
    photo: 'images/team/m2.jpg',
    linkedin: 'https://www.linkedin.com/in/haya-ahmed-5a1314333/',
    github: 'https://github.com/Haya155',
    email: 'hayamoh152002@gmail.com',
  },
  m3: {
    photo: 'images/team/m3.jpg',
    linkedin: 'https://www.linkedin.com/in/mohammad-mustafa-71a9193b1/',
    github: 'https://github.com/moazzam9444-wq',
    email: 'moazzam9444@gmail.com',
  },
  m4: {
    photo: 'images/team/m4.jpg',
    linkedin: 'https://www.linkedin.com/in/lujain-okour-06903b313/',
    github: 'https://github.com/lujainokour',
    email: 'okourlujain@gmail.com',
  },
  m5: {
    photo: 'images/team/m5.jpg',
    linkedin: 'https://www.linkedin.com/in/divbux/',
    github: 'https://github.com/wessamkhraisat98',
    email: 'wessam.khraisat98@gmail.com',
  },
  m6: {
    photo: 'images/team/m6.jpg',
    linkedin: 'https://www.linkedin.com/in/yasmeentalafha',
    github: 'https://github.com/yasmeenht',
    email: 'yasmeentalafha19@gmail.com',
  },
  m7: {
    photo: 'images/team/m7.jpg',
    linkedin: 'https://www.linkedin.com/in/amneh-alhazaimeh-a01a7a340/',
    github: 'https://github.com/amneh-01',
    email: 'Amnehalhazaimeho6@gmail.com',
  },
};
