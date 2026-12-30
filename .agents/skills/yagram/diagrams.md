# Diagrams

A part of the yagram skill, installed with [SKILL.md](SKILL.md) and overwritten with it.

A diagram names its parts and what leads where. **It has no places**: the package finds them.

```ts
{
  kind: "diagram",
  id: "order-states",
  title: "Where an order can be",
  diagram: {
    kind: "graph",
    label: "An order waits to be paid, then is sent, or is released",
    direction: "right",
    matches: { file: "src/status.ts", list: "ORDER_STATUSES" },
    nodes: {
      ordered: { title: "Someone orders", shape: "start" },
      waiting: { title: "Waiting", shape: "round", code: { file: "src/status.ts", from: "waiting: [" } },
      paid: { title: "Paid", shape: "round" },
      released: { title: "Released", shape: "round", names: { jobs: ["release-unpaid"] } },
    },
    arrows: [
      { from: "ordered", to: "waiting" },
      { from: "waiting", to: "paid", text: "the payment arrives" },
      { from: "waiting", to: "released", text: "a day passes", isLater: true },
    ],
  },
}
```

| The question                                  | Draw                                                                                                            |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Which states can it be in, and what moves it? | A `graph` of `round` states between a `start` and an `end`, `"right"` when few                                  |
| How is this decided?                          | A `graph` with a `decision` for each question, an arrow for each answer, and a `group` for who does it          |
| What is stored, and how does it relate?       | The catalog of tables with `show: { as: "diagram" }`. For a few tables of a larger model, a `graph` with `rows` |
| Who talks to whom, in what order?             | A `sequence`. A flow needs none: the page shows each as a sequence already                                      |
| What does this part depend on?                | A catalog of `codeFolders` or the like with `show: { as: "diagram" }`                                           |

- **Hold it to the code with `matches`** whenever its parts are the members of an array, an enum or a union of strings, or the names of a catalog. The parts' ids are then those names. The check fails on one the code has and the diagram lacks, and the other way round. A `start`, an `end` and a `decision` are never of the list. An object `as const` counts as an enum. A list that is spread, built from another or changed further down in its file cannot be read whole: name the ones that spell their names out, or have a catalog's source read it and match the catalog. An enum inside a class is named with it: `Order.Status`. One of a Rails model goes by its column: `status`, or `Order.status`. When the check says it cannot read all of a list, read that code yourself: leave `matches` out, and give each node or state the `code` it comes from. In Go, name the type: the strings its constants hold are the list (`"pending"`, not `StatusPending`), or their names where they hold numbers, without those made only of others, such as `Latest = V2`.
- **Otherwise hold its parts one by one**: `names` for what a catalog lists, and `code` for a line it stands on. A part with neither can go stale unseen.
- **Under fifteen parts, titles under thirty letters.** Split a larger one. A catalog of more than twenty things reads better as a table or as `links`.
- **`direction: "down"` fits a phone**, and `"right"` only a few short parts.
- **A section's title is its tab**, so keep it under about twenty letters: "Limits", "A box's size".
- **`steps` play on a `graph`** as on the system's drawing: `signals` are its arrows' texts, `boxes` its parts' ids. Where two arrows have one text, such as "yes", give each a `signal` of its own and name that.
- **It says what a flow doesn't.** Don't draw a flow's steps again.
- Its address is `#diagram/<id>`.
