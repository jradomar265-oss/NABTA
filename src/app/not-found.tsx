import Link from "next/link";

/** Global 404. */
export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-6">
      <div className="max-w-md text-center">
        <p className="t-micro text-plant-600">404</p>
        <h1 className="t-page mt-2">We could not find that page</h1>
        <p className="t-body mt-2">The link may be out of date, or the page may have moved.</p>
        <Link
          className="press mt-6 inline-flex min-h-11 items-center rounded-xl bg-plant-600 px-5 text-sm font-bold text-white hover:bg-plant-700"
          href="/"
        >
          Back to NABTA
        </Link>
      </div>
    </main>
  );
}
