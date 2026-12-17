import { useParams, useSearchParams } from "react-router-dom";
import Layout from "../components/layout/Layout";
import BackButton from "../components/ui/BackButton";
import PeopleSearch from "../components/people/PeopleSearch";
import PersonCard from "../components/people/PersonCard";
import { useP } from "../components/people/peopleUtil";

/**
 * «Xodim kartasi» — everything the platform knows about ONE person of the
 * plant (Laboratory, page key `people`, admin-only until the operator opens it).
 *
 *   /people                     find a person (the Verifix directory)
 *   /people?find=<name>&code=   a NAME from another page: one match opens the
 *                               card, namesakes are listed — never a guess
 *   /people/:employee_id        the card (identity = the Verifix employee id)
 */
export default function People() {
  const P = useP();
  const { employeeId } = useParams();
  const [params] = useSearchParams();
  // `?find=` is a name pressed on another page — namesakes to pick from, or
  // nobody found: the way back to that page. The bare search is a menu page.
  const fromName = !employeeId && Boolean(params.get("find"));
  return (
    <Layout title={P.title}>
      {/* The card is opened from a name on any page — back to that page, or
          to the search for a link opened cold. */}
      {employeeId ? (
        <>
          <BackButton to="/people" className="mb-2" />
          <PersonCard key={employeeId} eid={employeeId} />
        </>
      ) : (
        <>
          {fromName && <BackButton to="/people" className="mb-2" />}
          <PeopleSearch />
        </>
      )}
    </Layout>
  );
}
