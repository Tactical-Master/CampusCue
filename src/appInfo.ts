export const APP_NAME = '知生';
export const APP_ENGLISH_NAME = 'CampusCue';
export const APP_FULL_NAME = '知生 CampusCue';
export const APP_ID = 'com.campuscue.desktop';
export const PROJECT_MAINTAINER = {
  displayName: 'ZhaoGongZi',
  githubHandle: 'Tactical-Master',
  profileUrl: 'https://github.com/Tactical-Master',
  repositoryUrl: 'https://github.com/Tactical-Master/CampusCue',
} as const;
export const APP_VERSION =
  typeof __CAMPUSCUE_VERSION__ === 'string'
    ? __CAMPUSCUE_VERSION__
    : '开发版';

declare const __CAMPUSCUE_VERSION__: string;
