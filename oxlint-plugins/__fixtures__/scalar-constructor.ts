declare const brand: unique symbol

export type Count = number & { readonly [brand]: true }
export const Count = Object.freeze({ parse: (value: number) => value as Count })

export type Label = string & { readonly [brand]: true }
export const Label = Object.freeze({ make: (value: string) => value as Label })
