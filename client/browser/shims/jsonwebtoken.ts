/* Player and "server" are the same browser here, so a token identifies the local commander and protects nothing. */
export default {
  sign: (payload: object) => btoa(JSON.stringify(payload)),
  verify: (token: string) => JSON.parse(atob(token)) as object,
};
