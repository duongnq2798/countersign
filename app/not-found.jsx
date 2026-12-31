import { Foot, Head } from '../src/frame.jsx';

export const metadata = { title: 'Page not found | Countersign' };
export default function NotFound() {
  return <><Head /><main id="main" tabIndex={-1} className="band lost"><h1>There is nothing at this address.</h1><div className="acts"><a className="go" href="/">Go to the front page</a><a className="quiet" href="/app">Open the app</a></div></main><Foot /></>;
}
