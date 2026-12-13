export type AuthStackParamList = {
  Auth: undefined;
};

export type AppStackParamList = {
  Home: undefined;
  Live: undefined;
  NewSession: undefined;
  Camera: undefined;
  Analysis: undefined;
  Result: undefined;
  Report: undefined;
  History: undefined;
  Settings: undefined;
};

export type RootStackParamList = AuthStackParamList & AppStackParamList;

