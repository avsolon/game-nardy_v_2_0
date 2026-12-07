import { createContext, useContext } from 'react';
import { dictionaries, type Dict } from '../i18n';
import type { Lang } from '../sdk/yandex';

export interface AppCtx {
  lang: Lang;
  t: Dict;
}

export const AppContext = createContext<AppCtx>({ lang: 'ru', t: dictionaries.ru });
export const useApp = () => useContext(AppContext);
export const useT = () => useContext(AppContext).t;
