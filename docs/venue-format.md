# Venue text format

A venue is a grid seen from above. Each character is one square, 0.25 m on each side, so 4 characters make a metre.

| Character | Means |
| :-- | :-- |
| `.` or space | empty floor |
| `#` | wall |
| `E` | exit, a door to the outside |
| `o` | floor where people stand at the start |

Lines before the grid can set a name and a number of people:

```
name: Small shop
people: 60
// A line starting with // is a note.
############
#oooooo....E
#oooooo....E
############
```

- The outside of the grid counts as wall, except right behind an exit.
- Touching `E` squares make one door. Doors are numbered from the top left, row by row. The page writes each number on the plan.
- A door's width is its longest side, so draw doors one square deep.
- People are placed at random in the `o` squares, never overlapping. If the squares are too few, the results say how many fitted.
- Everyone walks to the exit that is nearest on foot, unless you turn on "people switch to a less crowded door".
- The longest side is 800 squares (200 m).

The page saves and opens this format with **Save as text** and **Open a text file**. `exitjam show hall4` prints a preset in it.
