// The guide part of the docs: language, types, angles, and the viewport.
// The function reference sits between "Angles" and "Viewport".

import type { ReactNode } from 'react'
import { EX } from './examples'
import { LiveExample } from './LiveExample'
import { C, Formula, H2, H3, Kbd, List, Note, P, Table } from './prose'

/** One table row; Table adds the keys. */
const row = (...cells: ReactNode[]) => cells

export function GettingStarted() {
  return (
    <section>
      <H2 id="getting-started">Getting started</H2>
      <P>
        The playground is a list of <em>lines</em> on the left and a picture on the right. Each line defines one object — a number,
        a vector, a point, a matrix, a plane — and everything you can draw is drawn. Change a line or drag a slider and every line
        that depends on it updates immediately.
      </P>
      <P>
        Every example on this page is live: edit the lines, press <Kbd>Enter</Kbd> for a new one, and use{' '}
        <em>Open in playground</em> to continue in the app (it opens as a new document and leaves your current one alone).
      </P>
      <LiveExample example={EX.first} />

      <H3 id="lines">Lines and names</H3>
      <P>
        A line is either a definition, <C>name = expression</C>, or a bare expression. A definition gives the value a name you can use
        in other lines, and labels it in the picture. A bare expression is just shown (and drawn, if it is drawable). Names start with a
        letter or <C>_</C> and may contain digits and <C>'</C>, like <C>v1</C> or <C>P'</C>. Function names such as <C>dot</C> or{' '}
        <C>scale</C> are reserved. A line like <C>f(x) = x^2</C> defines a function instead — see{' '}
        <a href="#functions" className="underline underline-offset-2">
          Your own functions
        </a>
        .
      </P>
      <LiveExample example={EX.bare} />

      <H3 id="sliders">Sliders</H3>
      <P>
        A line of the form <C>name = number</C> becomes a slider. Its range and step can be edited at both ends of the slider, and the
        play button sweeps it back and forth. Any expression may use the slider's name, so sliders are the way to make a construction
        move.
      </P>
      <LiveExample example={EX.slider} />

      <H3 id="order">Any order</H3>
      <P>
        Lines may refer to names defined further down — the playground works out the order itself. A name can only be defined once.
      </P>
      <LiveExample example={EX.anyOrder} />

      <H3 id="notes">Notes</H3>
      <P>
        A line starting with <C>//</C> is a note: it is shown as plain text, wraps when it's long, and is ignored. Empty lines are ignored too.
      </P>
      <LiveExample example={EX.notes} />

      <H3 id="groups">Groups</H3>
      <P>
        Groups keep a long sheet tidy — say, helper functions in one, construction lines in another. <em>Group</em> at the bottom of
        the sidebar adds one; name it right away. Drag lines under its header to put them in (or right-click a line →{' '}
        <em>Move to group</em>), and drag them out to take them out.
      </P>
      <List>
        <li>The chevron collapses a group: its lines are still evaluated and drawn, they just don't take space in the sidebar.</li>
        <li>The eye on the header hides everything the group draws, without touching each line's own checkbox.</li>
        <li>Dragging the header moves the whole group. Enter in the group name adds a line inside it.</li>
        <li>
          Right-click the header → <em>Add description</em> to say what the group shows, in a sentence or two under its name. Unlike
          a <C>//</C> note above the group, the description travels with it.
        </li>
        <li>
          Groups only organize: names stay global, so <C>v</C> in one group is the same <C>v</C> everywhere, and lines in different
          groups can refer to each other freely.
        </li>
        <li>
          Right-click the header to <em>Ungroup</em> (the lines stay) or <em>Delete group and lines</em> (with an Undo in the
          notification).
        </li>
      </List>

      <H3 id="errors">Errors and cycles</H3>
      <P>
        A line that can't be evaluated shows its error in red, and only that line (and lines that use it) stop working — the rest of
        the document keeps going. When a name is unknown, the app offers a button to create a slider for it.
      </P>
      <LiveExample example={EX.errors} />
      <P>
        Lines that depend on each other in a circle are reported as a cycle, with the whole loop spelled out:
      </P>
      <LiveExample example={EX.cycle} />
    </section>
  )
}

export function Syntax() {
  return (
    <section>
      <H2 id="syntax">Syntax</H2>
      <P>
        Expressions are parsed by a small hand-written parser — nothing is passed to JavaScript's <C>eval</C>.
      </P>

      <H3 id="operators">Numbers and operators</H3>
      <P>
        Numbers are written as <C>12</C>, <C>1.5</C>, <C>.5</C> or <C>1e-3</C>. From the tightest to the loosest binding:
      </P>
      <Table
        head={['Operator', 'Meaning', 'Note']}
        rows={[
          row(<C>( )</C>, 'grouping, function calls, components', <C>v.x</C>),
          row(<C>^</C>, 'power', <>right to left: <C>2^3^2</C> = <C>2^9</C></>),
          row(<C>-x</C>, 'negation', <><C>-2^2</C> = <C>-(2^2)</C> = −4</>),
          row(<><C>*</C> <C>/</C></>, 'multiply, divide', 'left to right'),
          row(<><C>+</C> <C>-</C></>, 'add, subtract', 'left to right'),
        ]}
      />
      <P>
        The pretty symbols <C>×</C>, <C>·</C>, <C>÷</C> and <C>−</C> are accepted as <C>*</C>, <C>*</C>, <C>/</C> and <C>-</C>.
      </P>
      <LiveExample example={EX.operators} />

      <H3 id="implicit">Implicit multiplication</H3>
      <P>
        A number followed directly by a name, a call or a parenthesis multiplies: <C>2a</C>, <C>3 cos(60)</C>, <C>2(1, 2)</C>,{' '}
        <C>2pi</C>. This only works right after a number literal — <C>a b</C> or <C>pi r</C> is an error; write <C>a * b</C>.
      </P>
      <LiveExample example={EX.implicit} />

      <H3 id="literals">Vectors and matrices</H3>
      <P>
        A parenthesised list of two or more numbers is a vector: <C>(1, 2)</C>, <C>(1, 2, 3)</C>. Components can be any expressions
        that give numbers, e.g. <C>(cos(a), sin(a))</C>. Vectors of any size work in calculations; 2D and 3D ones are drawn.
      </P>
      <P>
        A matrix is a list of rows in square brackets: <C>[[1, 0], [0, 1]]</C>. All rows must have the same length; matrices don't
        need to be square (a 3×4 matrix is fine).
      </P>
      <LiveExample example={EX.literals} />
      <P>
        You don't have to type the brackets. In the playground, <em>Matrix ▾</em> next to <em>Add line</em> adds a matrix of a chosen
        size. Click the preview of any matrix literal (or its <em>Edit</em> button) to edit it as a table in a panel beside the
        sidebar, with the picture updating live: <Kbd>Tab</Kbd>, <Kbd>Enter</Kbd> and the arrow keys move between cells, the small{' '}
        <em>+ / −</em> buttons add or remove rows and columns, and the line text follows — and vice versa. Cells may hold expressions like <C>cos(t)</C>; their current value is shown underneath. For a
        computed matrix such as <C>rotZ(45)</C>, right-click → <em>Convert to table of values</em> replaces the formula with its
        numbers.
      </P>

      <H3 id="components">Components .x .y .z .w</H3>
      <P>
        <C>.x</C>, <C>.y</C>, <C>.z</C> and <C>.w</C> read the 1st to 4th component of a vector, point or arrow. They work on any
        expression, including a parenthesised one.
      </P>
      <LiveExample example={EX.components} />

      <H3 id="constants">Constants</H3>
      <P>
        <C>pi</C> (or <C>π</C>) and <C>e</C> are built in. You may define your own <C>e</C>; your definition then wins.
      </P>
      <LiveExample example={EX.constants} />

      <H3 id="text">Text and labels</H3>
      <P>
        Text goes in double quotes: <C>"hello"</C>. Join it with anything using <C>+</C> — numbers and coordinates are written the
        way the sidebar shows them, rounded to 3 decimals: <C>"|v| = " + length(v)</C>. Or use a template in backticks, where{' '}
        <C>{'${…}'}</C> embeds any expression: <C>{'`|v| = ${length(v)}`'}</C>. <C>\n</C> breaks a line, <C>\"</C> is a quote.
      </P>
      <P>
        To put text in the picture, use <C>label(P, text)</C>: it is drawn just right of <C>P</C> in the line's color, without a
        dot; a third argument places it elsewhere — <C>"left"</C>, <C>"above"</C>, <C>"below"</C> or <C>"center"</C>.
        Because the text is an expression, labels update live as sliders move — handy for annotating a construction or a picture
        generated from code.
      </P>
      <LiveExample example={EX.text} />
    </section>
  )
}

export function Types() {
  return (
    <section>
      <H2 id="types">Types</H2>
      <P>Every value has one of these types. The type decides what an operator does and how the value is drawn.</P>
      <Table
        head={['Type', 'Written as', 'Drawn as']}
        rows={[
          row('number', <><C>1.5</C>, <C>dot(u, v)</C></>, 'nothing (a slider if it is name = number)'),
          row('vector', <><C>(1, 2)</C>, <C>(1, 2, 3)</C></>, 'an arrow from the origin'),
          row('point', <C>point(1, 2, 3)</C>, 'a dot'),
          row('direction', <C>dir(v)</C>, 'an arrow; ignores translations'),
          row('arrow', <C>arrow(P, v)</C>, 'an arrow from P'),
          row('matrix', <><C>[[1, 0], [0, 1]]</C>, <C>rotZ(30)</C></>, 'nothing, or its basis vectors when enabled'),
          row('plane / line', <><C>plane(N, d)</C>, <C>line(N, d)</C></>, 'a translucent square with its normal / a line'),
          row('segment', <C>segment(A, B)</C>, 'a line between two dots'),
          row('none', <>a missed <C>intersect</C></>, 'nothing'),
        ]}
      />

      <H3 id="affine">Points and vectors</H3>
      <P>
        Points are locations, vectors are displacements. Arithmetic follows the usual affine rules, so the type of the result tells you
        what you built:
      </P>
      <Table
        head={['Expression', 'Result']}
        rows={[
          row(<C>point − point</C>, 'vector (from the second to the first)'),
          row(<C>point ± vector</C>, 'point'),
          row(<C>vector ± vector</C>, 'vector'),
          row(<C>number * point</C>, <>point — so <C>(A + B) / 2</C> is the midpoint</>),
          row(<C>dir ± dir</C>, <>direction (<C>dir ± vector</C> gives a vector)</>),
          row(<C>vector * vector</C>, <>error — say <C>dot</C>, <C>cross</C> or <C>mul</C></>),
        ]}
      />
      <P>Mixing 2D and 3D, e.g. adding <C>(1, 2)</C> to <C>(1, 2, 3)</C>, is a dimension-mismatch error.</P>
      <LiveExample example={EX.affine} />

      <H3 id="arrows">Arrows and segments</H3>
      <P>
        An arrow is a vector attached to a base point. Adding a vector changes its direction but keeps the base; a matrix moves the base
        as a point and turns the direction. Segments work the same way: a matrix transforms both ends, and <C>length</C> measures
        them.
      </P>
      <LiveExample example={EX.arrows} />

      <H3 id="matrix-vector">Matrix × vector</H3>
      <P>
        <C>M * v</C> multiplies a matrix by a vector, point, arrow or segment (the matrix always goes on the left). When the matrix has
        exactly one column more than the vector has components, the vector is made <em>homogeneous</em> first:
      </P>
      <List>
        <li>
          points and plain vectors get <C>w = 1</C>, so translations apply to them;
        </li>
        <li>
          <C>dir(v)</C> gets <C>w = 0</C>, so translations are ignored and only the linear part acts.
        </li>
      </List>
      <Formula>{'[ A  t ] [ v ]   [ A·v + t·w ]\n[ 0  1 ] [ w ] = [     w     ]'}</Formula>
      <P>
        That is how <C>translate(…)</C> (a 3×3 matrix in 2D, 4×4 in 3D) moves points. A 3×4 matrix <C>[A | t]</C> works too and simply
        drops <C>w</C>.
      </P>
      <LiveExample example={EX.homogeneous} />
      <P>
        If the result has a <C>w</C> other than 0 or 1, the other components are divided by it — a perspective divide. This makes simple
        projection matrices work:
      </P>
      <LiveExample example={EX.projective} />

      <H3 id="composition">Composing transforms</H3>
      <P>
        <C>A * B</C> is the matrix product: apply <C>B</C> first, then <C>A</C>. Sizes must match (columns of <C>A</C> = rows of{' '}
        <C>B</C>), with one convenience: an n×n linear matrix and an (n+1)×(n+1) homogeneous one combine by treating the smaller one as{' '}
        <C>[[M, 0], [0, 1]]</C>. So a 3×3 rotation and a 4×4 translation compose into a 4×4 transform — and the order matters:
      </P>
      <LiveExample example={EX.compose} />
      <P>Incompatible sizes are an error rather than a guess:</P>
      <LiveExample example={EX.matmul} />

      <H3 id="powers">Matrix powers</H3>
      <P>
        <C>M^k</C> multiplies a square matrix by itself k times; <C>M^0</C> is the identity and negative powers use the inverse, so{' '}
        <C>M^-1</C> is <C>inverse(M)</C>. The exponent must be an integer.
      </P>
      <LiveExample example={EX.powers} />

      <H3 id="planes-lines">Planes and lines</H3>
      <P>
        A plane is stored by its equation: a normal vector <C>N</C> and an offset <C>d</C>. With a 2D normal the same equation
        describes a line. Instead of an offset you can pass a point the plane should go through.
      </P>
      <Formula>{'N · X + d = 0'}</Formula>
      <LiveExample example={EX.planes} />

      <H3 id="none">No value</H3>
      <P>
        Some questions have no answer — a segment that never reaches a plane has no intersection. Such a line shows "no value" with the
        reason instead of an error, and lines that use it explain why they can't be computed.
      </P>
      <LiveExample example={EX.none} />
    </section>
  )
}

export function Functions() {
  return (
    <section>
      <H2 id="functions">Your own functions</H2>
      <P>
        When the same formula shows up more than once, wrap it in a function. A function is a line with parameters in parentheses before
        the <C>=</C>; the right-hand side is a single expression that can use the parameters, other lines and other functions.
      </P>

      <H3 id="fn-define">Defining a function</H3>
      <P>
        <C>proj(a, b) = dot(a, b) / dot(b, b) * b</C> defines <C>proj</C>; call it like any built-in. A function line has no value of
        its own and draws nothing — the sidebar marks it with <em>ƒ</em> and shows how to call it. What a call returns depends on its
        arguments: the same function can take numbers, vectors, points or matrices, as long as the operations inside make sense for
        them.
      </P>
      <LiveExample example={EX.fnDefine} />

      <H3 id="fn-compose">Functions using functions</H3>
      <P>
        Functions can call each other and be defined in any order, just like other lines. They are evaluated with the same affine rules
        as everything else, so <C>mid(A, B)</C> of two points is a point.
      </P>
      <LiveExample example={EX.fnCompose} />
      <P>A function can also return a matrix — handy for a transform with a parameter:</P>
      <LiveExample example={EX.fnTransform} />

      <H3 id="fn-scope">Parameters and globals</H3>
      <List>
        <li>Inside the body a parameter hides a line with the same name: below, <C>x</C> in <C>f</C> is the argument, not 100.</li>
        <li>
          Any other name refers to a line of the document, so moving the <C>k</C> slider changes every call. An unknown name in a body
          offers a slider, as usual.
        </li>
        <li>
          Functions with no parameters, like <C>shift()</C>, are fine. Parameters can't be named after built-in functions.
        </li>
        <li>Functions can't call themselves (there is no <C>if</C> to stop the recursion) — that is reported as a cycle.</li>
      </List>
      <LiveExample example={EX.fnScope} />

      <H3 id="fn-errors">Function errors</H3>
      <P>
        A call with the wrong number of arguments shows the expected signature. An error inside the body names the function it came
        from. Using a function without calling it, or calling something that isn't a function, says so.
      </P>
      <LiveExample example={EX.fnErrors} />
    </section>
  )
}

export function Angles() {
  return (
    <section>
      <H2 id="angles">Angles</H2>
      <P>
        Angles are in <strong>degrees</strong> by default. The <em>deg / rad</em> toggle at the top of the sidebar switches the whole
        document to radians. The unit affects what <C>sin</C>, <C>cos</C>, <C>tan</C>, <C>rot</C>, <C>rotX</C>, <C>rotY</C> and{' '}
        <C>rotZ</C> expect, and what <C>asin</C>, <C>acos</C>, <C>atan</C>, <C>atan2</C> and <C>angle</C> return.
      </P>
      <P>
        Sliders hold plain numbers, so switching units re-reads them: <C>a = 90</C> means 90° in degree mode and 90 radians in radian
        mode. Try the toggle below.
      </P>
      <LiveExample example={EX.angles} />
    </section>
  )
}

export function ReferenceIntro() {
  return (
    <>
      <H2 id="reference">Function reference</H2>
      <P>
        Every built-in function, with its signature, the math behind it and a live example. Arguments written <C>[, z]</C> are optional.
        Wherever a vector is expected, a point works too. Use the search box in the sidebar to jump to a function.
      </P>
    </>
  )
}

export function Viewport() {
  return (
    <section>
      <H2 id="viewport">Viewport</H2>
      <P>
        The picture on the right is drawn with three.js. Axes are colored <span className="font-medium text-[#e5484d]">X red</span>,{' '}
        <span className="font-medium text-[#30a46c]">Y green</span> and <span className="font-medium text-[#3e63dd]">Z blue</span>;
        Z points up. Drag to orbit (3D) or pan (2D), scroll to zoom.
      </P>

      <H3 id="space">2D, 3D and Auto</H3>
      <P>
        The <em>Auto / 2D / 3D</em> switch picks the space. Auto shows 3D as soon as any visible object is three-dimensional, and 2D
        otherwise. Switching animates between the two: 2D is the 3D scene seen straight from above.
      </P>

      <H3 id="projection">Perspective and orthographic</H3>
      <P>
        In 3D, <em>Persp / Ortho</em> chooses the projection. Perspective looks natural; orthographic keeps parallel lines parallel and
        lengths comparable, which is handy for checking right angles.
      </P>

      <H3 id="coordinates">Which way is up</H3>
      <P>
        By default Z points up, as in math books, Blender and GeoGebra. Graphics usually puts Y up, so the right-click menu has{' '}
        <em>Coordinates</em> with three choices, saved with the graph:
      </P>
      <List>
        <li>
          <strong>Z up</strong>: math, Blender, GeoGebra.
        </li>
        <li>
          <strong>Y up</strong>: OpenGL and three.js. +Z points toward you.
        </li>
        <li>
          <strong>Y up, left-handed</strong>: Unity, DirectX and many graphics books. +Z points into the screen.
        </li>
      </List>
      <P>
        Only the picture changes, never the numbers. In a left-handed picture <code>cross(a, b)</code> points the other way from what the
        right-hand rule suggests; that is expected, and a small badge in the corner reminds you. 2D always shows the XY plane.
      </P>

      <H3 id="view-cube">View cube</H3>
      <P>
        The cube in the corner turns with the camera. Click one of its faces to look straight at that face in an orthographic view —
        e.g. <em>Top</em> shows the XY plane. While you look at a face, small tabs around the cube show the four neighbouring faces; click
        one to hop there. As soon as you orbit away, the view returns to the projection you had before, perspective or orthographic.
      </P>

      <H3 id="menus">Right-click menus</H3>
      <List>
        <li>
          <strong>On an object</strong> in the picture: edit its definition, hide it, change its color, show a matrix's basis, or delete
          it.
        </li>
        <li>
          <strong>On empty space</strong>: add a point there or a vector to there, look from a given side, switch projection or space, and
          reset the view.
        </li>
        <li>
          <strong>On a line</strong> in the sidebar: insert a line below, duplicate, move up or down, hide, color, show basis, delete.
        </li>
      </List>

      <H3 id="hover">Hover and colors</H3>
      <P>
        Hover over an object to see its value, rounded to 3 decimals. Each line has a color swatch: click it for the color picker with
        preset colors and a custom color. The eye button hides a line from the picture without deleting it.
      </P>

      <H3 id="basis">Matrix basis</H3>
      <P>
        A matrix isn't drawn by itself, but it can show what it does: turn on <em>Show basis</em> (the axes button on the line or the
        right-click menu) and the images of the basis vectors <C>i</C>, <C>j</C>, <C>k</C> appear in red, green and blue — they are the
        columns of the matrix — together with the transformed unit square or cube. For a 4×4 matrix they start from the translated
        origin.
      </P>
      <Formula>{'M · e₁ = first column,   M · e₂ = second column,   …'}</Formula>

      <H3 id="sharing">Sharing</H3>
      <P>
        The share button in the sidebar header copies a link that contains the whole document, compressed into the part after{' '}
        <C>#</C>. Nothing is uploaded anywhere: whoever opens the link gets the document as a new copy. The <em>Open in playground</em>{' '}
        buttons on this page use the same kind of link. The address bar itself only holds a short id of the graph you have open, so
        a reload brings back the same graph; your graphs are saved in the browser (see the menu under the graph's name).
      </P>
      <Note>
        Opening an example in the playground creates a new document; it does not replace the one you were working on.
      </Note>
    </section>
  )
}

export function Keyboard() {
  return (
    <section>
      <H2 id="keyboard">Keyboard</H2>
      <Table
        head={['Key', 'In the sidebar']}
        rows={[
          row(<Kbd>Enter</Kbd>, 'new line below'),
          row(<Kbd>Backspace</Kbd>, 'on an empty line: delete it'),
          row(<><Kbd>↑</Kbd> <Kbd>↓</Kbd></>, 'move between lines'),
          row(<Kbd>/</Kbd>, 'on this page: search the documentation'),
        ]}
      />
    </section>
  )
}

export function Cloud() {
  const mcp = `${location.origin}/mcp`
  return (
    <section>
      <H2 id="cloud">Accounts and AI</H2>
      <P>
        Vec works without an account: graphs are saved in your browser, with no limits, and never leave it. An account adds{' '}
        <em>cloud graphs</em>, which open on any device where you sign in — and which AI assistants can work on.
      </P>

      <H3 id="cloud-graphs">Cloud graphs</H3>
      <P>
        When you create a graph, choose <em>Cloud</em> instead of <em>This browser</em>; or move any graph either way from its{' '}
        <C>⋯</C> menu on the home screen (or the menu under its name in the editor). Each card shows where its graph lives. A
        server has a few cloud graphs per person; moving one back to the browser frees its place. <em>Export all</em> saves every
        graph, from both places, to one file.
      </P>
      <P>
        A cloud graph that is open in the editor follows changes made elsewhere — another tab, another device or an AI assistant —
        as they happen.
      </P>

      <H3 id="mcp">AI assistants (MCP)</H3>
      <P>
        Vec has an MCP server, so an assistant such as Claude can list your cloud graphs, read every line with its value or error,
        and add or change lines. It knows the language from a built-in reference and sees the same errors you do; you watch the
        picture change live. It can’t see graphs kept only in your browser, delete graphs, or touch your account.
      </P>
      <Table
        head={['Client', 'How to connect']}
        rows={[
          [
            'claude.ai',
            <>
              Settings → Connectors → <em>Add custom connector</em>, URL <C>{mcp}</C>
            </>,
          ],
          [
            'Claude Code',
            <>
              <C>claude mcp add --transport http vec {mcp}</C>, then <C>/mcp</C> to sign in
            </>,
          ],
          ['Other MCP clients', <>Streamable HTTP at the same URL, with OAuth sign-in</>],
        ]}
      />
      <P>
        The first time, a Vec page asks you to sign in and to allow the app. Your <em>Account</em> page lists the connected apps;{' '}
        <em>Disconnect</em> cuts one off at once.
      </P>
      <Note>Try: “In my graph Rotation, add a slider for the angle and show where the rotation sends (1, 0) and (0, 1).”</Note>
    </section>
  )
}
