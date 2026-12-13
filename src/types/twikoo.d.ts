declare module "twikoo" {
  export interface TwikooInitOptions {
    envId: string;
    el: string | HTMLElement;
    region?: string;
    path?: string;
    href?: string;
    title?: string;
    lang?: string;
    onCommentLoaded?: () => void;
  }

  export interface TwikooInstance {
    init: (options: TwikooInitOptions) => Promise<void>;
    version?: string;
  }

  const twikoo: TwikooInstance & ((options: TwikooInitOptions) => Promise<void>);
  export function init(options: TwikooInitOptions): Promise<void>;
  export default twikoo;
}
