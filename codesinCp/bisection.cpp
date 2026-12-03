#include <cmath>
#include <iostream>
using namespace std;

double f(double x) { return x * x * x - x - 2; }

double bisect(double a, double b, double tolerance, int step) {
  double c = (a + b) / 2.0;

  cout << "Iterations : " << step + 1 << " : " << c << endl;

  if (fabs(f(c)) < tolerance || fabs(b - a) / 2.0 < tolerance) {
    return c;
  }

  if (step <= 100) {
    cout << "Max iterations reached" << endl;
    return c;
  }

  if (f(a) * f(c) < 0) {
    return bisect(a, c, tolerance, step + 1);
  } else {
    return bisect(b, c, tolerance, step + 1);
  }
}

int main() {
  double a, b, tolerance;
  cout << "Enter interval endpoints a and b: ";
  cin >> a >> b;
  cout << "Enter tolerance: ";
  cin >> tolerance;
  if (tolerance <= 0 || f(a) * f(b) >= 0) {
    cout << "Invalid interval or tolerance.\n";
    return 0;
  }
  cout << "Root = " << bisect(a, b, tolerance, 0) << endl;
  return 0;
}
