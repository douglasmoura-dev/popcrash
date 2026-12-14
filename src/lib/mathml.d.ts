// MathML nos blocos A2UI (#203, Formula/Simulador): o @types/react ainda não tipa os elementos MathML Core.
import 'react';

type MathProps = import('react').DetailedHTMLProps<import('react').HTMLAttributes<HTMLElement>, HTMLElement> & { display?: 'block' | 'inline' };

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      math: MathProps;
      mrow: MathProps;
      mi: MathProps;
      mn: MathProps;
      mo: MathProps;
      mfrac: MathProps;
    }
  }
}
